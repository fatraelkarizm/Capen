"""Build the map data (gis/data/shops.geojson, gis/data/summary.json).

Inputs: data/penang_cafe_prices.csv, outputs/*.csv and gis/data/location_fixes.csv.
Run from the project folder: python gis/build_data.py

location_fixes.csv holds one checked position per shop, with its OpenStreetMap source. precision is
  shop      the shop or market itself is mapped
  building  the building or house number in the address is mapped
  street    only the street is known; radius_m is half its length
  area      only the estate, village or long road is known; radius_m covers it
gis/data/geocode_cache.csv is the older automatic result, kept for reference.
"""
import json
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "gis" / "data"


def records(path):
    return json.loads(pd.read_csv(path).to_json(orient="records"))


def main():
    df = pd.read_csv(ROOT / "data" / "penang_cafe_prices.csv", parse_dates=["date"])
    # Same outlier rule as 01_eda_cafe_cost_index.R: a price below half or above twice the
    # item's overall median is a typing error (e.g. RM 88.50 for fresh milk)
    rel = df.price / df.groupby("short").price.transform("median")
    df = df[rel.between(0.5, 2)].copy()
    df["month"] = df.date.dt.strftime("%Y-%m")
    months = sorted(df.month.unique())
    items = sorted(df.short.unique())

    # Median price per shop, item and month, as compact arrays (null = not priced that month)
    m = df.groupby(["premise_code", "short", "month"]).price.median().round(2)
    shops = df.drop_duplicates("premise_code")[["premise_code", "premise", "premise_type", "district"]]
    tiers = pd.read_csv(ROOT / "outputs" / "02_shop_tiers.csv")[["premise_code", "tier", "price_index"]]
    geo = pd.read_csv(OUT / "location_fixes.csv")
    shops = shops.merge(tiers, on="premise_code", how="left").merge(geo, on="premise_code", how="left")
    missing = shops.loc[shops.lat.isna(), ["premise_code", "premise"]]
    if len(missing):   # never guess a position
        raise SystemExit("Add these shops to gis/data/location_fixes.csv first:\n" + missing.to_string(index=False))

    feats = []
    for s in shops.itertuples():
        prices = {}
        for it in items:
            try:
                ser = m.loc[(s.premise_code, it)]
            except KeyError:
                continue
            prices[it] = [None if pd.isna(v) else float(v) for v in ser.reindex(months)]
        feats.append({
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": [round(s.lon, 5), round(s.lat, 5)]},
            "properties": {
                "code": int(s.premise_code), "name": s.premise, "type": s.premise_type,
                "district": s.district, "tier": s.tier if isinstance(s.tier, str) else "Not ranked",
                "index": None if pd.isna(s.price_index) else float(s.price_index),
                "precision": s.precision, "radius": int(s.radius_m),
                "place": s.note if isinstance(s.note, str) else "", "address": s.address, "prices": prices,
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
        # Evaluation tables shown on the Data and method page. to_json turns empty cells into null.
        "k_selection": records(o / "02_k_selection.csv"),
        "centres": records(o / "02_cluster_centres.csv"),
        "stability": records(o / "02_stability.csv"),
        "evaluation": records(o / "03_evaluation.csv"),
    }
    (OUT / "summary.json").write_text(json.dumps(summary, default=str), encoding="utf-8")
    print(len(feats), "shops;", shops.precision.value_counts(dropna=False).to_dict())


if __name__ == "__main__":
    main()
