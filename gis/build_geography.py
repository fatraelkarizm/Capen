"""Fetch the geography the price map draws and searches, from OpenStreetMap (ODbL).

Writes gis/data/district_outlines.geojson (detailed outlines, for drawing only; the analysis keeps
using KPDN's own district per shop) and gis/data/places.json (names for the search box).
Run from the project folder: python gis/build_geography.py
"""
import json
import math
import time
import urllib.parse
import urllib.request
from pathlib import Path

OUT = Path(__file__).resolve().parent / "data"
DISTRICTS = {9383945: "Timur Laut", 9383944: "Barat Daya", 9383946: "Seberang Perai Utara",
             9383947: "Seberang Perai Tengah", 7374838: "Seberang Perai Selatan"}
KINDS = ["city", "town", "village", "suburb", "quarter", "neighbourhood", "hamlet"]
TOLERANCE = 6  # metres the simplified outline may move


def overpass(query):
    body = urllib.parse.urlencode({"data": "[out:json][timeout:150];" + query}).encode()
    req = urllib.request.Request("https://overpass-api.de/api/interpreter", data=body,
                                 headers={"User-Agent": "python-urllib"})
    for wait in (10, 30, None):
        try:
            with urllib.request.urlopen(req, timeout=180) as r:
                return json.load(r)["elements"]
        except OSError:
            if wait is None:
                raise
            time.sleep(wait)


def metres(a, b):
    return 111195 * math.hypot((a[0] - b[0]) * math.cos(math.radians(5.35)), a[1] - b[1])


def simplify(pts):
    """Douglas-Peucker, run per way so that neighbouring districts keep the same border."""
    keep, stack = {0, len(pts) - 1}, [(0, len(pts) - 1)]
    while stack:
        i, j = stack.pop()
        ax, ay = pts[i]
        bx, by = pts[j]
        k = math.cos(math.radians(5.35))
        dx, dy = (bx - ax) * k, by - ay
        n = dx * dx + dy * dy
        best, at = 0, None
        for m in range(i + 1, j):
            px, py = (pts[m][0] - ax) * k, pts[m][1] - ay
            t = max(0, min(1, (px * dx + py * dy) / n)) if n else 0
            d = math.hypot(px - t * dx, py - t * dy) * 111195
            if d > best:
                best, at = d, m
        if best > TOLERANCE:
            keep.add(at)
            stack += [(i, at), (at, j)]
    return [pts[i] for i in sorted(keep)]


def join(ways):
    """Chain ways into closed rings."""
    ways, rings = list(ways), []
    while ways:
        ring = list(ways.pop(0))
        while ring[0] != ring[-1]:
            for i, w in enumerate(ways):
                if ring[-1] in (w[0], w[-1]):
                    w = ways.pop(i)
                    ring += (w if w[0] == ring[-1] else w[::-1])[1:]
                    break
            else:
                raise SystemExit("A district outline is not closed in OpenStreetMap right now.")
        rings.append(ring)
    return rings


def inside(p, ring):
    on = False
    for (x1, y1), (x2, y2) in zip(ring, ring[-1:] + ring[:-1]):
        if (y1 > p[1]) != (y2 > p[1]) and p[0] < (x2 - x1) * (p[1] - y1) / (y2 - y1) + x1:
            on = not on
    return on


def main():
    ids = ",".join(map(str, DISTRICTS))
    got = overpass(f"rel(id:{ids});out body;way(r);out tags geom;")
    shape = {e["id"]: simplify([(round(p["lon"], 5), round(p["lat"], 5)) for p in e["geometry"]])
             for e in got if e["type"] == "way"}
    coast = {e["id"] for e in got if e["type"] == "way" and e.get("tags", {}).get("natural") == "coastline"}
    feats, areas, borders = [], {}, set()
    for e in got:
        if e["type"] != "relation":
            continue
        ways = [m["ref"] for m in e["members"] if m["type"] == "way" and m["role"] in ("outer", "")]
        name = DISTRICTS[e["id"]]
        areas[name] = sorted(join(shape[w] for w in ways), key=len, reverse=True)
        borders |= set(ways) - coast
        feats.append({"type": "Feature", "properties": {"district": name},
                      "geometry": {"type": "MultiPolygon", "coordinates": [[r] for r in areas[name]]}})
    # Land borders on their own, so the map does not outline the whole coast
    feats.append({"type": "Feature", "properties": {"border": 1},
                  "geometry": {"type": "MultiLineString", "coordinates": [shape[w] for w in sorted(borders)]}})
    (OUT / "district_outlines.geojson").write_text(
        json.dumps({"type": "FeatureCollection", "features": feats}, separators=(",", ":")), encoding="utf-8")

    time.sleep(3)
    names, seen = [], []
    found = overpass(f'nwr["place"~"^({"|".join(KINDS)})$"]["name"](5.1,100.15,5.6,100.6);out center tags;')
    for e in sorted(found, key=lambda e: (KINDS.index(e["tags"]["place"]), e["type"] != "node", e["id"])):
        c = e.get("center", e)
        p, name = (round(c["lon"], 5), round(c["lat"], 5)), e["tags"]["name"]
        home = next((d for d, rings in areas.items() if any(inside(p, r) for r in rings)), None)
        if not home or any(n == name and metres(p, q) < 2500 for n, q in seen):
            continue
        seen.append((name, p))
        names.append([name, e["tags"]["place"], *p, home])
    (OUT / "places.json").write_text(json.dumps(names, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print({d: sum(map(len, r)) for d, r in areas.items()}, len(borders), "border ways,", len(names), "places")


if __name__ == "__main__":
    main()
