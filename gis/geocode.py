"""Geocode Penang PriceCatcher shops with OpenStreetMap Nominatim.

Results are cached in gis/data/geocode_cache.csv, so reruns only query new shops.
Run from the project folder: python gis/geocode.py
"""
import csv, json, re, time, urllib.parse, urllib.request
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / "gis" / "data" / "geocode_cache.csv"
UA = {"User-Agent": "capen-gis/1.0 (student project)"}
BOX = (100.15, 5.1, 100.6, 5.6)  # lon/lat bounds of Penang


def query(q, poi=False):
    url = "https://nominatim.openstreetmap.org/search?" + urllib.parse.urlencode(
        {"q": q, "format": "json", "limit": 5, "countrycodes": "my",
         "viewbox": ",".join(map(str, BOX)), "bounded": 1})
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30) as r:
        res = json.load(r)
    time.sleep(1.1)  # Nominatim limit: 1 request per second
    if poi:  # a name search only counts when it hits an actual shop or market
        res = [r for r in res if r.get("class") in ("shop", "amenity", "building")]
    return (float(res[0]["lat"]), float(res[0]["lon"])) if res else None


def candidates(row):
    addr = str(row.address or "")
    name = re.sub(r"^TESCO( EXTRA)?", "LOTUS'S", row.premise)  # Tesco stores are now Lotus's
    name = re.sub(r"\(PG\)|\d{3,}|SDN\.? ?BHD\.?|\s+", " ", name).strip()
    post = re.search(r"\b1[0-4]\d{3}\b", addr)
    parts = [p.strip() for p in addr.split(",") if p.strip()]
    yield f"{name}, Pulau Pinang", "name"
    yield f"{addr}, Pulau Pinang", "address"
    if len(parts) > 1:
        yield f"{', '.join(parts[1:])}, Pulau Pinang", "area"
    if post:
        yield f"{post.group()} Pulau Pinang", "postcode"


def main():
    shops = pd.read_csv(ROOT / "data" / "penang_cafe_prices.csv",
                        usecols=["premise_code"]).drop_duplicates()
    lk = pd.read_parquet(ROOT / "data" / "raw" / "lookup_premise.parquet")
    shops = shops.merge(lk, on="premise_code")
    done = pd.read_csv(CACHE) if CACHE.exists() else pd.DataFrame(columns=["premise_code"])
    todo = shops[~shops.premise_code.isin(done.premise_code)]
    CACHE.parent.mkdir(parents=True, exist_ok=True)
    new = not CACHE.exists()
    with open(CACHE, "a", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        if new:
            w.writerow(["premise_code", "lat", "lon", "precision"])
        for row in todo.itertuples():
            hit, prec = None, "none"
            for q, p in candidates(row):
                try:
                    hit = query(q, poi=(p == "name"))
                except Exception as e:
                    print("error", row.premise_code, e)
                if hit:
                    prec = p
                    break
            w.writerow([row.premise_code, *(hit or ("", "")), prec])
            f.flush()
            print(row.premise_code, prec, row.premise)


if __name__ == "__main__":
    main()
