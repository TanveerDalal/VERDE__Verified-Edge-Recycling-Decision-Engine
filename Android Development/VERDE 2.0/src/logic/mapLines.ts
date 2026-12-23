// The "Lines" view: Cambridge's own streets drawn from the bundled data, so the map still works with no internet.

import type { MapGraph } from './mapData';
import { fromScreen, type MapView, toScreen } from './mapView';

/** Never draw more than this many street pieces at once, so a zoomed-out view can't make the phone struggle. */
export const MAX_DRAWN_EDGES = 12000;

/**
 * An SVG path ("M x y L x y ...") of every street piece in the map area plus `overscan` pixels all round.
 * `offset` is added to every coordinate (the drawing layer starts `overscan` pixels up and left of the map area).
 */
export function streetPath(g: MapGraph, v: MapView, overscan: number, offset: number): string {
  const nw = fromScreen(v, -overscan, -overscan);
  const se = fromScreen(v, v.width + overscan, v.height + overscan);
  const north = nw.lat;
  const south = se.lat;
  const west = nw.lon;
  const east = se.lon;
  const parts: string[] = [];
  let drawn = 0;
  for (const e of g.edges) {
    const a = e[0];
    const b = e[1];
    const aLat = g.lat[a];
    const aLon = g.lon[a];
    const bLat = g.lat[b];
    const bLon = g.lon[b];
    // Skip a piece if both ends are off the same side of the map area.
    if ((aLat > north && bLat > north) || (aLat < south && bLat < south) || (aLon < west && bLon < west) || (aLon > east && bLon > east)) {
      continue;
    }
    if (++drawn > MAX_DRAWN_EDGES) break;
    const p = toScreen(v, aLat, aLon);
    let d = `M${(p.x + offset).toFixed(1)} ${(p.y + offset).toFixed(1)}`;
    if (e.length === 4) {
      let la = Math.round(aLat * g.scale);
      let lo = Math.round(aLon * g.scale);
      const bends = e[3];
      for (let i = 0; i + 1 < bends.length; i += 2) {
        la += bends[i];
        lo += bends[i + 1];
        const q = toScreen(v, la / g.scale, lo / g.scale);
        d += `L${(q.x + offset).toFixed(1)} ${(q.y + offset).toFixed(1)}`;
      }
    }
    const end = toScreen(v, bLat, bLon);
    d += `L${(end.x + offset).toFixed(1)} ${(end.y + offset).toFixed(1)}`;
    parts.push(d);
  }
  return parts.join('');
}
