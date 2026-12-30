// The Map tab's bundled data: recycling points and the walking street network of Cambridge, from OpenStreetMap.
// The file (src/data/cambridge-map.json) is built by tools/map/build_map_data.py, so the format here must match that script.
// Data (c) OpenStreetMap contributors, https://www.openstreetmap.org/copyright

export type BinKind = 'glass' | 'textiles' | 'batteries' | 'other';
/** What the Map's Filter can show. 'recycling' is everything; 'other' is points that take other recycling; 'centres' is household recycling centres. */
export type Chip = 'recycling' | 'glass' | 'batteries' | 'textiles' | 'other' | 'centres';

/** One street piece as stored: [from junction, to junction, length in metres, optional shape points]. */
export type RawEdge = [number, number, number] | [number, number, number, number[]];

export interface RawBin {
  id: string;
  la: number;
  lo: number;
  k: string[];
  n?: string;
  h?: string;
  c?: number;
  a?: string;
  y?: number;
  nn: number;
  nd: number;
}

export interface RawMapData {
  v: number;
  credit: string;
  licence: string;
  dataDate: string;
  box: number[];
  scale: number;
  nodes: number[];
  edges: RawEdge[];
  bins: RawBin[];
}

export interface MapBin {
  id: string;
  lat: number;
  lon: number;
  kinds: BinKind[];
  name?: string;
  /** OpenStreetMap opening hours, exactly as written there. */
  hours?: string;
  /** True for a household recycling centre (a "tip") rather than a bring bank. */
  centre: boolean;
  /** OpenStreetMap access tag when it is not public: customers, private, permit or no. */
  access?: string;
  /** Year the point was last edited in OpenStreetMap. */
  year?: number;
  /** Nearest street junction, and the distance from it to the bin in metres. */
  node: number;
  nodeMetres: number;
}

/** Streets as flat arrays, so route finding on 27,000 junctions stays quick on a phone. */
export interface MapGraph {
  count: number;
  lat: Float64Array;
  lon: Float64Array;
  /** Neighbours of junction i are entries start[i] .. start[i+1]-1 of to / len / edge. */
  start: Int32Array;
  to: Int32Array;
  len: Float64Array;
  edge: Int32Array;
  edges: RawEdge[];
  scale: number;
}

export interface MapData {
  graph: MapGraph;
  bins: MapBin[];
  credit: string;
  licence: string;
  dataDate: string;
  box: number[];
}

const KINDS: BinKind[] = ['glass', 'textiles', 'batteries', 'other'];

export function parseMapData(raw: RawMapData): MapData {
  const scale = raw.scale || 100000;
  const count = Math.floor(raw.nodes.length / 2);
  const lat = new Float64Array(count);
  const lon = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    lat[i] = raw.nodes[2 * i] / scale;
    lon[i] = raw.nodes[2 * i + 1] / scale;
  }

  // Each street piece can be walked both ways, so it appears in the lists of both of its junctions.
  const degree = new Int32Array(count + 1);
  for (const e of raw.edges) {
    degree[e[0]]++;
    degree[e[1]]++;
  }
  const start = new Int32Array(count + 1);
  for (let i = 0; i < count; i++) start[i + 1] = start[i] + degree[i];
  const fill = start.slice(0, count);
  const to = new Int32Array(start[count]);
  const len = new Float64Array(start[count]);
  const edge = new Int32Array(start[count]);
  raw.edges.forEach((e, index) => {
    const [a, b, length] = e;
    to[fill[a]] = b;
    len[fill[a]] = length;
    edge[fill[a]++] = index;
    to[fill[b]] = a;
    len[fill[b]] = length;
    edge[fill[b]++] = index;
  });

  const bins: MapBin[] = raw.bins.map((b) => ({
    id: b.id,
    lat: b.la,
    lon: b.lo,
    kinds: b.k.filter((k): k is BinKind => (KINDS as string[]).includes(k)),
    name: b.n,
    hours: b.h,
    centre: b.c === 1,
    access: b.a,
    year: b.y,
    node: b.nn,
    nodeMetres: b.nd,
  }));

  return {
    graph: { count, lat, lon, start, to, len, edge, edges: raw.edges, scale },
    bins,
    credit: raw.credit,
    licence: raw.licence,
    dataDate: raw.dataDate,
    box: raw.box,
  };
}

/** Which bins a chip shows. Points that don't say what they take appear only under the general Recycling chip. */
export function binMatchesChip(bin: MapBin, chip: Chip): boolean {
  if (chip === 'recycling') return true;
  if (chip === 'centres') return bin.centre;
  return bin.kinds.includes(chip);
}
