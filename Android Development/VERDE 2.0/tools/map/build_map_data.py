"""
VERDE map data, step 5: build the one small data file the Map tab will carry.

Usage (PowerShell, one line; count_bins.py must sit in the same folder):
    py build_map_data.py "C:\\Users\\<you>\\Downloads\\cambridgeshire-latest.osm.pbf"

Optional: a smaller area, as south west north east (degrees), for a smaller file:
    py build_map_data.py "<file>" 52.17 0.08 52.24 0.17

It writes cambridge-map.json next to the script, holding
  * the recycling points (type, position, name, opening hours, year last edited),
  * the walking street network (junctions and the street pieces between them,
    with their lengths and shapes), cut down to the biggest connected piece,
  * for each recycling point, the nearest street junction.

It prints the file size and does a self-check: a walking route between two bins,
worked out with Dijkstra, next to the straight-line distance.

Data: (c) OpenStreetMap contributors, https://www.openstreetmap.org/copyright
"""
import gzip
import heapq
import json
import math
import os
import sys
from collections import Counter

import osmium

from count_bins import CAMBRIDGE_BOX, data_date, kinds_of

OUT_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "cambridge-map.json")

WALKABLE = {
    "footway", "path", "pedestrian", "residential", "living_street", "service",
    "unclassified", "tertiary", "tertiary_link", "secondary", "secondary_link",
    "primary", "primary_link", "cycleway", "track", "steps", "road", "bridleway",
}
FOOT_OK = ("yes", "designated", "permissive")


def metres(lat1, lon1, lat2, lon2):
    r = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def can_walk(tags):
    hw = tags.get("highway")
    if hw not in WALKABLE:
        return False
    foot = tags.get("foot")
    if foot == "no":
        return False
    if tags.get("access") in ("no", "private") and foot not in FOOT_OK:
        return False
    if hw == "service" and tags.get("service") in ("driveway", "parking_aisle"):
        return False
    if hw == "cycleway" and foot not in FOOT_OK:
        return False
    return True


class Builder(osmium.SimpleHandler):
    def __init__(self, box):
        super().__init__()
        self.box = box
        self.segments = []   # lists of (ref, lat, lon) inside the box
        self.bins = []

    def inside(self, lat, lon):
        s, w, n, e = self.box
        return s <= lat <= n and w <= lon <= e

    def _bin(self, kind_letter, oid, tags, lat, lon, ts):
        if tags.get("amenity") != "recycling" or not self.inside(lat, lon):
            return
        kinds = sorted(kinds_of(tags))
        b = {
            "id": "%s%d" % (kind_letter, oid),
            "la": round(lat, 5), "lo": round(lon, 5),
            "k": kinds,
        }
        name = tags.get("name") or tags.get("operator") or tags.get("brand")
        if name:
            b["n"] = name
        if tags.get("opening_hours"):
            b["h"] = tags["opening_hours"]
        if tags.get("recycling_type") == "centre":
            b["c"] = 1
        if tags.get("access") in ("private", "customers", "permit", "no"):
            b["a"] = tags["access"]
        if ts.year >= 2005:
            b["y"] = ts.year
        self.bins.append(b)

    def node(self, n):
        if "amenity" in n.tags and n.location.valid():
            self._bin("n", n.id, n.tags, n.location.lat, n.location.lon, n.timestamp)

    def way(self, w):
        tags = w.tags
        if "amenity" in tags:
            try:
                loc = w.nodes[0].location
                if loc.valid():
                    self._bin("w", w.id, tags, loc.lat, loc.lon, w.timestamp)
            except Exception:
                pass
        if "highway" not in tags or not can_walk(tags):
            return
        run = []
        for nd in w.nodes:
            loc = nd.location
            if loc.valid() and self.inside(loc.lat, loc.lon):
                run.append((nd.ref, loc.lat, loc.lon))
            else:
                if len(run) >= 2:
                    self.segments.append(run)
                run = []
        if len(run) >= 2:
            self.segments.append(run)


def build_graph(segments):
    """Keep junctions and ends as graph nodes; the rest become the shape of an edge."""
    uses = Counter()
    for seg in segments:
        for ref, _, _ in seg:
            uses[ref] += 1
        uses[seg[0][0]] += 1   # ends count as junctions
        uses[seg[-1][0]] += 1
    index = {}
    pos = []
    edges = []  # (a, b, length, [(lat, lon) in between])
    for seg in segments:
        start = 0
        for i in range(1, len(seg)):
            if uses[seg[i][0]] >= 2 or i == len(seg) - 1:
                piece = seg[start:i + 1]
                ends = []
                for ref, la, lo in (piece[0], piece[-1]):
                    if ref not in index:
                        index[ref] = len(pos)
                        pos.append((la, lo))
                    ends.append(index[ref])
                length = sum(metres(piece[j][1], piece[j][2], piece[j + 1][1], piece[j + 1][2])
                             for j in range(len(piece) - 1))
                if ends[0] != ends[1]:
                    edges.append((ends[0], ends[1], length, [(p[1], p[2]) for p in piece[1:-1]]))
                start = i
    return pos, edges


def biggest_piece(pos, edges):
    parent = list(range(len(pos)))

    def find(x):
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    for a, b, _, _ in edges:
        ra, rb = find(a), find(b)
        if ra != rb:
            parent[ra] = rb
    sizes = Counter(find(i) for i in range(len(pos)))
    root, _ = sizes.most_common(1)[0]
    keep = {}
    new_pos = []
    for i, p in enumerate(pos):
        if find(i) == root:
            keep[i] = len(new_pos)
            new_pos.append(p)
    new_edges = [(keep[a], keep[b], l, g) for a, b, l, g in edges if a in keep]
    return new_pos, new_edges, len(pos)


def snap(bins, pos):
    for b in bins:
        best, bi = None, -1
        cos = math.cos(math.radians(b["la"]))
        for i, (la, lo) in enumerate(pos):
            d = (la - b["la"]) ** 2 + ((lo - b["lo"]) * cos) ** 2
            if best is None or d < best:
                best, bi = d, i
        b["nn"] = bi
        b["nd"] = round(metres(b["la"], b["lo"], pos[bi][0], pos[bi][1]))


def dijkstra(n, edges, src, dst):
    adj = [[] for _ in range(n)]
    for a, b, l, _ in edges:
        adj[a].append((b, l))
        adj[b].append((a, l))
    dist = {src: 0.0}
    heap = [(0.0, src)]
    while heap:
        d, u = heapq.heappop(heap)
        if u == dst:
            return d
        if d > dist.get(u, 1e18):
            continue
        for v, l in adj[u]:
            nd = d + l
            if nd < dist.get(v, 1e18):
                dist[v] = nd
                heapq.heappush(heap, (nd, v))
    return None


def main():
    args = sys.argv[1:]
    if len(args) not in (1, 5) or not os.path.isfile(args[0]):
        print('Usage: py build_map_data.py "path\\to\\cambridgeshire-latest.osm.pbf" [south west north east]')
        sys.exit(1)
    box = CAMBRIDGE_BOX if len(args) == 1 else tuple(float(x) for x in args[1:])
    print("Reading the map file ... (about a minute)")
    h = Builder(box)
    h.apply_file(args[0], locations=True)
    print("  street pieces read: %d, recycling points: %d" % (len(h.segments), len(h.bins)))

    pos, edges = build_graph(h.segments)
    pos, edges, before = biggest_piece(pos, edges)
    print("  junctions: %d (dropped %d cut off from the main network), street pieces: %d" % (
        len(pos), before - len(pos), len(edges)))
    snap(h.bins, pos)

    flat = []
    for la, lo in pos:
        flat += [round(la * 1e5), round(lo * 1e5)]
    out_edges = []
    for a, b, l, g in edges:
        e = [a, b, round(l, 1)]
        if g:
            deltas = []
            pla, plo = round(pos[a][0] * 1e5), round(pos[a][1] * 1e5)
            for la, lo in g:
                ila, ilo = round(la * 1e5), round(lo * 1e5)
                deltas += [ila - pla, ilo - plo]
                pla, plo = ila, ilo
            e.append(deltas)
        out_edges.append(e)

    data = {
        "v": 1,
        "credit": "(c) OpenStreetMap contributors",
        "licence": "https://www.openstreetmap.org/copyright",
        "dataDate": data_date(args[0]),
        "box": list(box),
        "scale": 100000,
        "nodes": flat,
        "edges": out_edges,
        "bins": h.bins,
    }
    text = json.dumps(data, separators=(",", ":"), ensure_ascii=False)
    with open(OUT_FILE, "w", encoding="utf-8") as f:
        f.write(text)
    raw = len(text.encode("utf-8"))
    packed = len(gzip.compress(text.encode("utf-8")))
    print()
    print("Saved: %s" % OUT_FILE)
    print("  file size: %.2f MB (about %.2f MB when compressed)" % (raw / 1e6, packed / 1e6))
    far = sum(1 for b in h.bins if b["nd"] > 150)
    print("  bins more than 150 m from a street junction: %d of %d" % (far, len(h.bins)))

    if len(h.bins) >= 2:
        a, b = h.bins[0], h.bins[len(h.bins) // 2]
        d = dijkstra(len(pos), edges, a["nn"], b["nn"])
        straight = metres(a["la"], a["lo"], b["la"], b["lo"])
        print()
        print("Self-check: walking from one bin to another")
        print("  straight line: %d m, along the streets: %s" % (
            straight, ("%d m" % d) if d is not None else "no route found"))
    print("(c) OpenStreetMap contributors")


if __name__ == "__main__":
    main()
