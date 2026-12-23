"""
VERDE map data, step 4: how old is the information on the Cambridge recycling points?

Usage (PowerShell, one line; count_bins.py must sit in the same folder):
    py point_ages.py "C:\\Users\\<you>\\Downloads\\cambridgeshire-latest.osm.pbf"

For the Cambridge box it counts glass, textile and battery points by the year they
were last edited in OpenStreetMap, and how many carry a check_date tag (a mapper
saying "I went and looked on this date"). A point nobody has touched for many years
may be gone. A recent edit does not prove it is still there, but it is a good sign.

Nothing is saved. Data: (c) OpenStreetMap contributors.
"""
import os
import sys
from collections import Counter

import osmium

from count_bins import CAMBRIDGE_BOX, in_box, kinds_of

BUCKETS = ("2019 or earlier", "2020-2022", "2023-2024", "2025-2026")
KINDS = ("glass", "textiles", "batteries")


def bucket(year):
    if year <= 2019:
        return BUCKETS[0]
    if year <= 2022:
        return BUCKETS[1]
    if year <= 2024:
        return BUCKETS[2]
    return BUCKETS[3]


class Ager(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.by_kind = {k: Counter() for k in KINDS}
        self.totals = Counter()
        self.checked = Counter()
        self.oldest = {}
        self.no_date = 0

    def _see(self, tags, lat, lon, ts):
        if tags.get("amenity") != "recycling" or not in_box(lat, lon, CAMBRIDGE_BOX):
            return
        if ts.year < 2005:  # the file carries no edit dates
            self.no_date += 1
            return
        kinds = kinds_of(tags)
        for k in KINDS:
            if k in kinds:
                self.totals[k] += 1
                self.by_kind[k][bucket(ts.year)] += 1
                if tags.get("check_date") or tags.get("survey:date"):
                    self.checked[k] += 1
                if k not in self.oldest or ts < self.oldest[k]:
                    self.oldest[k] = ts

    def node(self, n):
        if "amenity" in n.tags and n.location.valid():
            self._see(n.tags, n.location.lat, n.location.lon, n.timestamp)

    def way(self, w):
        if "amenity" not in w.tags:
            return
        try:
            loc = w.nodes[0].location
        except Exception:
            return
        if loc.valid():
            self._see(w.tags, loc.lat, loc.lon, w.timestamp)


def main():
    if len(sys.argv) != 2 or not os.path.isfile(sys.argv[1]):
        print('Usage: py point_ages.py "path\\to\\cambridgeshire-latest.osm.pbf"')
        sys.exit(1)
    h = Ager()
    print("Reading ... (about a minute)")
    h.apply_file(sys.argv[1], locations=True)
    print()
    print("LAST EDITED, Cambridge box (points in each age group)")
    print("  %-10s %6s  %s" % ("type", "total", "   ".join("%-15s" % b for b in BUCKETS)))
    for k in KINDS:
        cells = "   ".join("%-15d" % h.by_kind[k][b] for b in BUCKETS)
        print("  %-10s %6d  %s" % (k, h.totals[k], cells))
    print()
    for k in KINDS:
        old = h.oldest.get(k)
        print("  %-10s with a check_date tag: %d | oldest edit: %s" % (
            k, h.checked[k], old.date() if old else "-"))
    print()
    if h.no_date:
        print("Note: %d points had no edit date in this file, so they are left out." % h.no_date)
    print("(c) OpenStreetMap contributors")


if __name__ == "__main__":
    main()
