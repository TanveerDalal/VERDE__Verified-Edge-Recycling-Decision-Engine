"""
VERDE map data, step 1: count what OpenStreetMap knows about recycling points.

Usage (PowerShell, one line):
    py count_bins.py "C:\\Users\\<you>\\Downloads\\cambridgeshire-latest.osm.pbf"

It reads an OpenStreetMap extract (.osm.pbf) and counts every amenity=recycling
point, by what it takes: glass, textiles, batteries, other. It counts the whole
file (the county) and a box around Cambridge. It also counts how many have
opening hours, and how many say nothing about what they take.

The result is printed and saved next to the script as osm_counts.json, so the
numbers can go in the report.

Data: (c) OpenStreetMap contributors, https://www.openstreetmap.org/copyright
"""
import json
import os
import sys

import osmium

# A box around Cambridge city: south, west, north, east (degrees).
CAMBRIDGE_BOX = (52.15, 0.05, 52.26, 0.21)

TYPES = ("glass", "textiles", "batteries", "other")


def yes(tags, *keys):
    return any(tags.get(k) == "yes" for k in keys)


def kinds_of(tags):
    """Which of our bin types does this recycling point take?"""
    kinds = set()
    if yes(tags, "recycling:glass_bottles", "recycling:glass"):
        kinds.add("glass")
    if yes(tags, "recycling:clothes", "recycling:shoes", "recycling:textiles"):
        kinds.add("textiles")
    if yes(tags, "recycling:batteries"):
        kinds.add("batteries")
    takes_something = any(k.startswith("recycling:") and v == "yes" for k, v in tags)
    if not kinds and takes_something:
        kinds.add("other")
    elif kinds and any(
        k.startswith("recycling:") and v == "yes" and k not in (
            "recycling:glass_bottles", "recycling:glass", "recycling:clothes",
            "recycling:shoes", "recycling:textiles", "recycling:batteries")
        for k, v in tags
    ):
        kinds.add("other")
    return kinds


def in_box(lat, lon, box):
    s, w, n, e = box
    return s <= lat <= n and w <= lon <= e


def new_tally():
    t = {"points": 0, "centres": 0, "unknown_contents": 0, "with_opening_hours": 0}
    for k in TYPES:
        t[k] = 0
    return t


class Counter(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.county = new_tally()
        self.city = new_tally()
        self.from_ways = 0

    def _count(self, tags, lat, lon):
        if tags.get("amenity") != "recycling":
            return
        kinds = kinds_of(tags)
        tallies = [self.county]
        if in_box(lat, lon, CAMBRIDGE_BOX):
            tallies.append(self.city)
        for t in tallies:
            t["points"] += 1
            if tags.get("recycling_type") == "centre":
                t["centres"] += 1
            if tags.get("opening_hours"):
                t["with_opening_hours"] += 1
            if not kinds:
                t["unknown_contents"] += 1
            for k in kinds:
                t[k] += 1

    def node(self, n):
        if "amenity" in n.tags and n.location.valid():
            self._count(n.tags, n.location.lat, n.location.lon)

    def way(self, w):
        # Bigger sites (recycling centres) are often drawn as an outline.
        # Use the first corner as the position.
        if "amenity" not in w.tags:
            return
        try:
            loc = w.nodes[0].location
        except Exception:
            return
        if loc.valid():
            before = self.county["points"]
            self._count(w.tags, loc.lat, loc.lon)
            if self.county["points"] > before:
                self.from_ways += 1


def data_date(path):
    """The date of the OpenStreetMap data in the file, if the header says."""
    try:
        with osmium.io.Reader(path, osmium.osm.osm_entity_bits.NOTHING) as r:
            return r.header().get("osmosis_replication_timestamp") or "unknown"
    except Exception:
        return "unknown"


def show(title, t):
    print(title)
    print("  recycling points in total : %d" % t["points"])
    print("  glass banks               : %d" % t["glass"])
    print("  textile / clothes banks   : %d" % t["textiles"])
    print("  battery drop-offs         : %d" % t["batteries"])
    print("  other recycling           : %d" % t["other"])
    print("  recycling centres         : %d" % t["centres"])
    print("  with opening hours        : %d" % t["with_opening_hours"])
    print("  not saying what they take : %d" % t["unknown_contents"])
    print()


def main():
    if len(sys.argv) != 2 or not os.path.isfile(sys.argv[1]):
        print('Usage: py count_bins.py "path\\to\\cambridgeshire-latest.osm.pbf"')
        sys.exit(1)
    path = sys.argv[1]
    print("Reading %s ... (about a minute)" % os.path.basename(path))
    h = Counter()
    h.apply_file(path, locations=True)
    date = data_date(path)
    print()
    print("OpenStreetMap data date: %s" % date)
    print()
    show("WHOLE FILE (Cambridgeshire)", h.county)
    show("CAMBRIDGE BOX (%s)" % ", ".join(str(x) for x in CAMBRIDGE_BOX), h.city)
    print("Recycling points drawn as outlines (counted above): %d" % h.from_ways)
    print("(c) OpenStreetMap contributors")
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "osm_counts.json")
    with open(out, "w", encoding="utf-8") as f:
        json.dump(
            {"data_date": date, "county": h.county, "cambridge_box": h.city,
             "box": CAMBRIDGE_BOX, "points_from_outlines": h.from_ways},
            f, indent=2)
    print("Saved: %s" % out)


if __name__ == "__main__":
    main()
