// Where things sit on the Map tab's screen. A "view" is the centre of the map, the zoom, and the size of the map area.
// All positions are in pixels from the top-left corner of the map area. Pure maths, so it is tested without a phone.

import { fromWorldPixel, type LatLon, TILE_SIZE, worldPixel } from './geo';

export interface MapView {
  lat: number;
  lon: number;
  zoom: number;
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

export function clampZoom(zoom: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(zoom)));
}

export function toScreen(v: MapView, lat: number, lon: number): Point {
  const c = worldPixel(v.lat, v.lon, v.zoom);
  const p = worldPixel(lat, lon, v.zoom);
  return { x: p.x - c.x + v.width / 2, y: p.y - c.y + v.height / 2 };
}

export function fromScreen(v: MapView, x: number, y: number): LatLon {
  const c = worldPixel(v.lat, v.lon, v.zoom);
  return fromWorldPixel(c.x + x - v.width / 2, c.y + y - v.height / 2, v.zoom);
}

/** The new centre after the map has been dragged by (dx, dy) pixels. Dragging right moves the centre left. */
export function panned(v: MapView, dx: number, dy: number): LatLon {
  return fromScreen(v, v.width / 2 - dx, v.height / 2 - dy);
}

export interface TileSpec {
  key: string;
  z: number;
  x: number;
  y: number;
  /** Position of the tile's top-left corner on screen. */
  left: number;
  top: number;
}

/** The map pictures needed to fill the map area plus `overscan` pixels all round. */
export function tilesFor(v: MapView, overscan: number): TileSpec[] {
  const c = worldPixel(v.lat, v.lon, v.zoom);
  const originX = c.x - v.width / 2;
  const originY = c.y - v.height / 2;
  const count = 2 ** v.zoom;
  const x0 = Math.floor((originX - overscan) / TILE_SIZE);
  const x1 = Math.floor((originX + v.width + overscan) / TILE_SIZE);
  const y0 = Math.floor((originY - overscan) / TILE_SIZE);
  const y1 = Math.floor((originY + v.height + overscan) / TILE_SIZE);
  const out: TileSpec[] = [];
  for (let ty = Math.max(0, y0); ty <= Math.min(count - 1, y1); ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      const wrapped = ((tx % count) + count) % count;
      out.push({
        key: `${v.zoom}/${wrapped}/${ty}@${tx}`,
        z: v.zoom,
        x: wrapped,
        y: ty,
        left: tx * TILE_SIZE - originX,
        top: ty * TILE_SIZE - originY,
      });
    }
  }
  return out;
}

export function tileUrl(template: string, z: number, x: number, y: number): string {
  return template.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y));
}

/** The centre and zoom that fit all these points in the map area, keeping `pad` pixels clear of the edges. */
export function fitView(
  points: LatLon[],
  width: number,
  height: number,
  pad: number,
  minZoom: number,
  maxZoom: number,
): { lat: number; lon: number; zoom: number } {
  const lats = points.map((p) => p.lat);
  const lons = points.map((p) => p.lon);
  const lat = (Math.min(...lats) + Math.max(...lats)) / 2;
  const lon = (Math.min(...lons) + Math.max(...lons)) / 2;
  for (let zoom = maxZoom; zoom > minZoom; zoom--) {
    const v = { lat, lon, zoom, width, height };
    const fits = points.every((p) => {
      const s = toScreen(v, p.lat, p.lon);
      return s.x >= pad && s.x <= width - pad && s.y >= pad && s.y <= height - pad;
    });
    if (fits) return { lat, lon, zoom };
  }
  return { lat, lon, zoom: minZoom };
}
