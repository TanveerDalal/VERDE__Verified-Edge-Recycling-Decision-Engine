"""
VERDE map data, step 6: check our walking routes against a trusted router.

Usage (PowerShell, one line):
    py check_routes.py "C:\\Users\\<you>\\Downloads\\cambridge-map.json"

It picks 8 pairs of recycling points in Cambridge (the same 8 every time), works out the
walking distance between their nearest street junctions with the same method the app uses
(Dijkstra on the bundled streets), and asks OpenStreetMap's own walking router
(the FOSSGIS OSRM "foot" server that openstreetmap.org uses) for the same trip.
Then it prints both distances side by side and saves route_check.json for the report.

It makes 8 requests, one a second. If the router cannot be reached, it still prints
a link for each pair so you can open it and read the distance yourself.

Data: (c) OpenStreetMap contributors, https://www.openstreetmap.org/copyright
"""
import heapq
import json
import math
import os
import random
import statistics
import sys
import time
import urllib.request

PAIRS = 8
MIN_STRAIGHT_M = 400
MAX_STRAIGHT_M = 3000
USER_AGENT = "VERDE-university-project/1.0 (MSc project, Anglia Ruskin University)"
ROUTER = "https://routing.openstreetmap.de/routed-foot/route/v1/driving/%s,%s;%s,%s?overview=false"
HUMAN_LINK = "https://www.openstreetmap.org/directions?engine=fossgis_osrm_foot&route=%s%%2C%s%%3B%s%%2C%s"


def metres(lat1, lon1, lat2, lon2):
    r = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def load(path):
    with open(path, encoding="utf-8") as f:
        data = json.load(f)
    scale = data["scale"]
    n = len(data["nodes"]) // 2
    pos = [(data["nodes"][2 * i] / scale, data["nodes"][2 * i + 1] / scale) for i in range(n)]
    adj = [[] for _ in range(n)]
    for e in data["edges"]:
        adj[e[0]].append((e[1], e[2]))
        adj[e[1]].append((e[0], e[2]))
    return data, pos, adj


def dijkstra(adj, src, dst):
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


def ask_router(a, b):
    """Walking distance in metres from the trusted router, or None if it cannot be reached."""
    url = ROUTER % (("%.5f" % a[1]), ("%.5f" % a[0]), ("%.5f" % b[1]), ("%.5f" % b[0]))
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            body = json.loads(r.read().decode("utf-8"))
        return float(body["routes"][0]["distance"])
    except Exception:
        return None


def pick_pairs(data, pos, count, rng):
    nodes = sorted({b["nn"] for b in data["bins"]})
    pairs = []
    tries = 0
    while len(pairs) < count and tries < 5000:
        tries += 1
        a, b = rng.sample(nodes, 2)
        straight = metres(pos[a][0], pos[a][1], pos[b][0], pos[b][1])
        if MIN_STRAIGHT_M <= straight <= MAX_STRAIGHT_M and (a, b) not in pairs and (b, a) not in pairs:
            pairs.append((a, b))
    return pairs


def main(ask=ask_router):
    if len(sys.argv) != 2 or not os.path.isfile(sys.argv[1]):
        print('Usage: py check_routes.py "path\\to\\cambridge-map.json"')
        sys.exit(1)
    data, pos, adj = load(sys.argv[1])
    rng = random.Random(20261223)
    pairs = pick_pairs(data, pos, PAIRS, rng)
    print("Checking %d routes against OpenStreetMap's walking router ..." % len(pairs))
    print()
    rows = []
    for i, (a, b) in enumerate(pairs, 1):
        ours = dijkstra(adj, a, b)
        theirs = ask(pos[a], pos[b])
        straight = metres(pos[a][0], pos[a][1], pos[b][0], pos[b][1])
        link = HUMAN_LINK % ("%.5f" % pos[a][0], "%.5f" % pos[a][1], "%.5f" % pos[b][0], "%.5f" % pos[b][1])
        diff = None if (ours is None or theirs is None or theirs == 0) else (ours - theirs) / theirs * 100
        rows.append({"pair": i, "straight_m": round(straight), "ours_m": None if ours is None else round(ours),
                     "router_m": None if theirs is None else round(theirs),
                     "difference_percent": None if diff is None else round(diff, 1), "link": link})
        print("%d. straight line %5d m | VERDE %s | router %s | difference %s" % (
            i, straight,
            "no route" if ours is None else "%5d m" % ours,
            "not reached" if theirs is None else "%5d m" % theirs,
            "-" if diff is None else "%+.1f%%" % diff))
        if theirs is None:
            print("   open this to read the router's distance yourself: " + link)
        time.sleep(1.1)
    got = [r["difference_percent"] for r in rows if r["difference_percent"] is not None]
    print()
    if got:
        within = sum(1 for g in got if abs(g) <= 10)
        print("Compared %d of %d routes. Typical difference: %.1f%% (median of the absolute values)." % (
            len(got), len(rows), statistics.median(abs(g) for g in got)))
        print("Within 10%% of the trusted router: %d of %d." % (within, len(got)))
    else:
        print("The router could not be reached, so nothing was compared. Use the links above.")
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "route_check.json")
    with open(out, "w", encoding="utf-8") as f:
        json.dump({"router": "FOSSGIS OSRM foot (routing.openstreetmap.de)", "pairs": rows}, f, indent=2)
    print("Saved: %s" % out)
    print("(c) OpenStreetMap contributors")


if __name__ == "__main__":
    main()
