"""
VERDE map data, step 3: compare OpenStreetMap with the council's own list.

Usage (PowerShell, one line; count_bins.py must sit in the same folder):
    py compare_council.py "C:\\Users\\<you>\\Downloads\\cambridgeshire-latest.osm.pbf"

What it does
  1. Looks up where each of Cambridge City Council's recycling points is, using
     OpenStreetMap's free search (Nominatim): one request a second, about 25
     seconds in all. The answers are saved in council_sites.json, so the next
     run does not ask again. Delete that file to look them up afresh.
  2. Reads the map file and, for each council site, finds the nearest OpenStreetMap
     recycling point and what it says it takes.
  3. Counts the OpenStreetMap glass, textile and battery points that are NOT near
     any council site ("OSM only").
  4. Prints a table and saves council_compare.json.

The council list below was read from cambridge.gov.uk/find-a-recycling-point.
The council page changes, so check the "takes" columns by hand before relying
on them. Positions come from a search by name and are only street-level: look
at the distance column before trusting a match.

Data: (c) OpenStreetMap contributors, https://www.openstreetmap.org/copyright
"""
import json
import math
import os
import sys
import time
import urllib.parse
import urllib.request

import osmium

from count_bins import CAMBRIDGE_BOX, kinds_of

HERE = os.path.dirname(os.path.abspath(__file__))
SITES_FILE = os.path.join(HERE, "council_sites.json")
OUT_FILE = os.path.join(HERE, "council_compare.json")
USER_AGENT = "VERDE-university-project/1.0 (MSc student project, Anglia Ruskin University)"
NEAR_METRES = 100

# name, search text, what the council says it takes, closed?
COUNCIL = [
    ("Arbury Court", "Arbury Court, Cambridge", "batteries textiles", False),
    ("Cherry Hinton Hall", "Cherry Hinton Hall car park, Cambridge", "textiles", False),
    ("Chesterton Road", "Chesterton Road recreation ground, Cambridge", "glass", False),
    ("Church Street (Chesterton rec)", "Church Street Chesterton recreation ground, Cambridge", "batteries textiles", False),
    ("Coldham's Lane (Beehive Centre)", "Beehive Centre, Coldham's Lane, Cambridge", "textiles", False),
    ("Fawcett Road", "Fawcett Road, Cambridge", "glass", False),
    ("George IV Street", "George IV Street, Cambridge", "batteries textiles", False),
    ("Glebe Farm Drive", "Glebe Farm Drive, Cambridge", "glass", False),
    ("Gwydir Street", "Gwydir Street car park, Cambridge", "textiles", False),
    ("Hauxton Road (Waitrose)", "Waitrose, Hauxton Road, Cambridge", "batteries textiles", False),
    ("Hawkey Road", "Hawkey Road, Cambridge", "glass", False),
    ("Hills Road Sports Centre", "Hills Road Sports Centre, Cambridge", "textiles", False),
    ("Histon Road (Bermuda Terrace)", "Bermuda Terrace, Histon Road, Cambridge", "textiles", False),
    ("Howard Road (Barnwell Baptist Church)", "Barnwell Baptist Church, Howard Road, Cambridge", "textiles", False),
    ("Kilmaine Close", "Kilmaine Close, Cambridge", "batteries textiles", False),
    ("Kingsway", "Kingsway, Cambridge", "textiles", False),
    ("Lammas Land", "Lammas Land car park, Cambridge", "batteries textiles", False),
    ("Newmarket Road (Tesco)", "Tesco, Newmarket Road, Cambridge", "batteries textiles", False),
    ("Osprey Drive", "Osprey Drive, Cambridge", "textiles", True),
    ("Pool Way (Abbey pool)", "Abbey Pool, Pool Way, Cambridge", "batteries textiles", False),
    ("St Catherine's Road (Meadows)", "Meadows Community Centre, Cambridge", "textiles", True),
    ("Wulfstan Way", "Wulfstan Way, Cambridge", "textiles", False),
]


def metres(lat1, lon1, lat2, lon2):
    r = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def geocode_all():
    """Ask Nominatim once for each council site; save the answers."""
    s, w, n, e = CAMBRIDGE_BOX
    sites = []
    errors = 0
    for i, (name, query, takes, closed) in enumerate(COUNCIL):
        params = urllib.parse.urlencode({
            "q": query, "format": "jsonv2", "limit": 1,
            "viewbox": "%s,%s,%s,%s" % (w, n, e, s), "bounded": 1,
        })
        req = urllib.request.Request(
            "https://nominatim.openstreetmap.org/search?" + params,
            headers={"User-Agent": USER_AGENT})
        lat = lon = None
        shown = ""
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                data = json.loads(r.read().decode("utf-8"))
            if data:
                lat, lon = float(data[0]["lat"]), float(data[0]["lon"])
                shown = data[0].get("display_name", "")[:70]
        except Exception as ex:
            errors += 1
            shown = "lookup failed: %s" % ex
        print("  %2d/%d %s -> %s" % (i + 1, len(COUNCIL), name, shown or "not found"))
        sites.append({"name": name, "query": query, "takes": takes, "closed": closed,
                      "lat": lat, "lon": lon, "found_as": shown})
        time.sleep(1.1)  # the free service allows one request a second
    if errors:
        print("%d lookups failed (internet or the free service busy). Nothing saved: run it again in a few minutes." % errors)
        sys.exit(1)
    with open(SITES_FILE, "w", encoding="utf-8") as f:
        json.dump(sites, f, indent=2)
    return sites


class Collector(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.points = []  # (lat, lon, kinds, label)

    def _add(self, tags, lat, lon):
        if tags.get("amenity") != "recycling":
            return
        s, w, n, e = CAMBRIDGE_BOX
        if not (s <= lat <= n and w <= lon <= e):
            return
        label = tags.get("name") or tags.get("operator") or ""
        self.points.append((lat, lon, kinds_of(tags), label))

    def node(self, n):
        if "amenity" in n.tags and n.location.valid():
            self._add(n.tags, n.location.lat, n.location.lon)

    def way(self, w):
        if "amenity" not in w.tags:
            return
        try:
            loc = w.nodes[0].location
        except Exception:
            return
        if loc.valid():
            self._add(w.tags, loc.lat, loc.lon)


def main():
    if len(sys.argv) != 2 or not os.path.isfile(sys.argv[1]):
        print('Usage: py compare_council.py "path\\to\\cambridgeshire-latest.osm.pbf"')
        sys.exit(1)

    if os.path.isfile(SITES_FILE):
        with open(SITES_FILE, encoding="utf-8") as f:
            sites = json.load(f)
        print("Using the saved council positions in council_sites.json")
    else:
        print("Looking up the council's %d sites (about 25 seconds) ..." % len(COUNCIL))
        sites = geocode_all()

    print("Reading the map file ... (about a minute)")
    c = Collector()
    c.apply_file(sys.argv[1], locations=True)
    pts = c.points

    results = []
    near_any = set()
    for site in sites:
        row = dict(site)
        if site["lat"] is None:
            row.update(nearest_m=None, osm_kinds=[], verdict="council site could not be placed (search found nothing)")
            results.append(row)
            continue
        best = None
        for idx, (la, lo, kinds, label) in enumerate(pts):
            d = metres(site["lat"], site["lon"], la, lo)
            if best is None or d < best[0]:
                best = (d, idx)
        near = [i for i, (la, lo, k, l) in enumerate(pts)
                if metres(site["lat"], site["lon"], la, lo) <= NEAR_METRES]
        near_any.update(near)
        osm_kinds = sorted({k for i in near for k in pts[i][2]})
        want = site["takes"].split()
        missing = [k for k in want if k not in osm_kinds]
        if not near:
            verdict = "no OSM point within %d m (nearest %s m)" % (
                NEAR_METRES, int(best[0]) if best else "-")
        elif missing:
            verdict = "OSM point there, missing: %s" % ", ".join(missing)
        else:
            verdict = "OK"
        row.update(nearest_m=int(best[0]) if best else None, osm_kinds=osm_kinds,
                   n_near=len(near), verdict=verdict)
        results.append(row)

    print()
    print("COUNCIL SITE vs OPENSTREETMAP (within %d m)" % NEAR_METRES)
    for r in results:
        flag = " [closed]" if r["closed"] else ""
        print("  %-38s%s" % (r["name"], flag))
        print("      council: %-20s OSM nearby: %-28s -> %s" % (
            r["takes"], ", ".join(r["osm_kinds"]) or "-", r["verdict"]))

    found = [r for r in results if r["lat"] is not None]
    matched = [r for r in found if r.get("n_near", 0) > 0]
    ok = [r for r in found if r["verdict"] == "OK"]
    print()
    print("SUMMARY")
    print("  council sites                         : %d (%d placed on the map)" % (len(results), len(found)))
    print("  with an OSM recycling point within %d m: %d" % (NEAR_METRES, len(matched)))
    print("  and OSM covers everything the council lists: %d" % len(ok))
    only = {}
    for kind in ("glass", "textiles", "batteries"):
        total = sum(1 for p in pts if kind in p[2])
        away = sum(1 for i, p in enumerate(pts) if kind in p[2] and i not in near_any)
        only[kind] = {"in_box": total, "not_near_a_council_site": away}
        print("  OSM %-9s in the city box: %3d, of which not near any council site: %3d" % (
            kind, total, away))
    print()
    print("(c) OpenStreetMap contributors")
    with open(OUT_FILE, "w", encoding="utf-8") as f:
        json.dump({"near_metres": NEAR_METRES, "sites": results, "osm_only": only}, f, indent=2)
    print("Saved: %s" % OUT_FILE)


if __name__ == "__main__":
    main()
