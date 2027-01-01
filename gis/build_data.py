"""Build the map data (gis/data/shops.geojson, gis/data/summary.json).

Inputs: data/penang_cafe_prices.csv, outputs/*.csv and gis/data/geocode_cache.csv.
Run from the project folder after gis/geocode.py: python gis/build_data.py
"""
import json
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "gis" / "data"
# Approximate district centres, used when a shop address could not be geocoded
DISTRICT_CENTRE = {
    "Timur Laut": (5.41, 100.31), "Barat Daya": (5.33, 100.24),
    "Seberang Perai Utara": (5.47, 100.42), "Seberang Perai Tengah": (5.36, 100.44),
    "Seberang Perai Selatan": (5.22, 100.48),
}


def main():
    df = pd.read_csv(ROOT / "data" / "penang_cafe_prices.csv", parse_dates=["date"])
    df["month"] = df.date.dt.strftime("%Y-%m")
    months = sorted(df.month.unique())
    items = sorted(df.short.unique())

    # Median price per shop, item and month, as compact arrays (null = not priced that month)
    m = df.groupby(["premise_code", "short", "month"]).price.median().round(2)
    shops = df.drop_duplicates("premise_code")[["premise_code", "premise", "premise_type", "district"]]
    tiers = pd.read_csv(ROOT / "outputs" / "02_shop_tiers.csv")[["premise_code", "tier", "price_index"]]
    geo = pd.read_csv(OUT / "geocode_cache.csv")
    # Hand-checked locations (gis/data/location_fixes.csv) win over the geocoder
    fix = pd.read_csv(OUT / "location_fixes.csv").set_index("premise_code")
    geo = geo.set_index("premise_code")
    geo.loc[fix.index.intersection(geo.index), ["lat", "lon"]] = fix[["lat", "lon"]]
    geo.loc[fix.index.intersection(geo.index), "precision"] = "checked"
    geo = geo.reset_index()
    shops = shops.merge(tiers, on="premise_code", how="left").merge(geo, on="premise_code", how="left")

    rng = np.random.default_rng(351)
    feats = []
    for s in shops.itertuples():
        lat, lon, prec = s.lat, s.lon, s.precision
        if pd.isna(lat):
            lat, lon = DISTRICT_CENTRE[s.district]
            prec = "district"
        if prec in ("postcode", "district", "area"):  # spread shops that share one point
            r = 0.012 if prec == "district" else 0.004
            lat += rng.normal(0, r)
            lon += rng.normal(0, r)
        prices = {}
        for it in items:
            try:
                ser = m.loc[(s.premise_code, it)]
            except KeyError:
                continue
            prices[it] = [None if pd.isna(v) else float(v) for v in ser.reindex(months)]
        feats.append({
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": [round(lon, 5), round(lat, 5)]},
            "properties": {
                "code": int(s.premise_code), "name": s.premise, "type": s.premise_type,
                "district": s.district, "tier": s.tier if isinstance(s.tier, str) else "Not ranked",
                "index": None if pd.isna(s.price_index) else float(s.price_index),
                "precision": prec, "prices": prices,
            },
        })
    (OUT / "shops.geojson").write_text(
        json.dumps({"type": "FeatureCollection", "features": feats}, separators=(",", ":")),
        encoding="utf-8")

    # Penang-wide median per item and month, used to colour shops by relative price
    med = df.groupby(["short", "month"]).price.median().round(2).unstack().reindex(columns=months)
    o = ROOT / "outputs"
    summary = {
        "months": months, "items": items,
        "median": {it: [None if pd.isna(v) else float(v) for v in med.loc[it]] for it in items},
        "cci": pd.read_csv(o / "01_cafe_cost_index_monthly.csv").to_dict("records"),
        "cci_district": pd.read_csv(o / "01_cci_by_district.csv").to_dict("records"),
        "cci_type": pd.read_csv(o / "01_cci_by_shop_type.csv").to_dict("records"),
        "trend": pd.read_csv(o / "03_trend_per_item.csv").to_dict("records"),
        "festival": pd.read_csv(o / "03_festival_effects.csv").to_dict("records"),
    }
    (OUT / "summary.json").write_text(json.dumps(summary, default=str), encoding="utf-8")
    print(len(feats), "shops;", shops.precision.value_counts(dropna=False).to_dict())


if __name__ == "__main__":
    main()
