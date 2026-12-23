"""
VERDE map data, step 2: look closer at the Cambridge recycling points.

Usage (PowerShell, one line, count_bins.py must sit in the same folder):
    py inspect_bins.py "C:\\Users\\<you>\\Downloads\\cambridgeshire-latest.osm.pbf"

Prints, for the Cambridge box only:
  1. the recycling centres (name, opening hours, position)
  2. the battery drop-offs (name or operator, position)
  3. the points that do not say what they take: which tags they carry,
     and a few examples

Nothing is saved. Data: (c) OpenStreetMap contributors.
"""
import os
import sys
from collections import Counter

import osmium

from count_bins import CAMBRIDGE_BOX, in_box, kinds_of


def label(tags):
    for key in ("name", "operator", "brand", "description", "ref"):
        if tags.get(key):
            return tags[key]
    return "(no name)"


class Looker(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.centres = []
        self.batteries = []
        self.unknown = []
        self.unknown_keys = Counter()

    def _see(self, tags, lat, lon):
        if tags.get("amenity") != "recycling" or not in_box(lat, lon, CAMBRIDGE_BOX):
            return
        kinds = kinds_of(tags)
        row = (label(tags), tags.get("opening_hours", "-"), round(lat, 5), round(lon, 5))
        if tags.get("recycling_type") == "centre":
            self.centres.append(row)
        if tags.get("recycling:batteries") == "yes":
            self.batteries.append(row)
        if not kinds:
            self.unknown.append((row, {t.k: t.v for t in tags}))
            for t in tags:
                self.unknown_keys[t.k] += 1

    def node(self, n):
        if "amenity" in n.tags and n.location.valid():
            self._see(n.tags, n.location.lat, n.location.lon)

    def way(self, w):
        if "amenity" not in w.tags:
            return
        try:
            loc = w.nodes[0].location
        except Exception:
            return
        if loc.valid():
            self._see(w.tags, loc.lat, loc.lon)


def main():
    if len(sys.argv) != 2 or not os.path.isfile(sys.argv[1]):
        print('Usage: py inspect_bins.py "path\\to\\cambridgeshire-latest.osm.pbf"')
        sys.exit(1)
    h = Looker()
    print("Reading ... (about a minute)")
    h.apply_file(sys.argv[1], locations=True)

    print()
    print("RECYCLING CENTRES in the Cambridge box: %d" % len(h.centres))
    for name, hours, lat, lon in h.centres:
        print("  %s | hours: %s | %s, %s" % (name, hours, lat, lon))

    print()
    print("BATTERY DROP-OFFS in the Cambridge box: %d" % len(h.batteries))
    for name, hours, lat, lon in h.batteries:
        print("  %s | %s, %s" % (name, lat, lon))

    print()
    print("POINTS NOT SAYING WHAT THEY TAKE: %d" % len(h.unknown))
    print("  most common tags on them:")
    for key, count in h.unknown_keys.most_common(12):
        print("    %-28s %d" % (key, count))
    print("  five examples:")
    for row, tags in h.unknown[:5]:
        keep = {k: v for k, v in tags.items() if k != "amenity"}
        print("    %s | %s, %s | %s" % (row[0], row[2], row[3], keep))
    print()
    print("(c) OpenStreetMap contributors")


if __name__ == "__main__":
    main()
