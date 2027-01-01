# Capen: Café Cost Analytics for Penang

*What café ingredients cost in Penang, when prices rise, and where to buy for less.*

CPC351 Principles of Data Analytics project, Group 24, Universiti Sains Malaysia (Semester 1, 2026/2027).

Capen tracks the price of nine everyday café ingredients (sugar, wheat flour, eggs, sweetened creamer,
margarine, Milo, fresh milk, tea bags and Nescafe) in about 170 shops across Penang, using four years of
official daily price data from 2023 to 2026.

| | Problem 1: Where to buy | Problem 2: When prices rise |
|---|---|---|
| Question | Which Penang shops are cheapest for café ingredients? | How do prices change over time, before festivals, and by shop type and district? |
| Method | K-means clustering of shops by relative price per item | Linear regression on log(price) |
| Evaluation | Elbow (SSE), silhouette, cluster profiles, sensitivity to the item threshold | R² (overall and within items), RMSE and MAPE on 2026 vs two baselines, residual plots, sensitivity to the festival window |
| Script | `02_problem1_kmeans_where_to_buy.R` | `03_problem2_regression_when_prices_rise.R` |

## Key findings

From the current data (outputs in `outputs/`, charts in `figures/`):

- **Café Cost Index.** One of each of 8 basket items cost RM 80.58 in January 2024 and RM 80.86 in
  December 2026 (+0.4%). The total stayed flat, but individual items moved in opposite directions.
- **Shop type matters most.** Over the last 6 months the basket cost RM 73.58 at hypermarkets and
  RM 88.15 at *kedai runcit* (small grocery shops), about 20% more.
- **Three price tiers (K-means, k = 3).** Budget (32 shops, 8.5% below the Penang median), Mid-range (51)
  and Premium (22, 8.5% above). The ten cheapest shops are all 99 Speedmart branches in Seberang Perai.
  Most *kedai runcit* are in the Premium tier.
- **Trends (2023-2025).** Nescafe rose about 6.5% a year, Milo 5.9% and fresh milk 3.7%. Wheat flour fell
  4.6% a year. Sugar stayed at RM 2.85 the whole time: it is a government-controlled price.
- **Festivals.** In the 21 days before Deepavali, prices were about 2.6% higher than on other days. There
  was no meaningful rise before Chinese New Year or Hari Raya Aidilfitri. This is an association: Deepavali
  falls in October or November, so it may overlap with other year-end changes, such as egg prices.
- **Forecasting limit.** The regression explains systematic effects but not next year's price at a
  given shop. On 2026 data, the shop's own last known price (MAPE 6.9%) beats the model (9.4%),
  because shop prices are sticky. The model is used to explain, not to forecast.

## How to run

Install R 4.3 or later, then run from this folder:

```
Rscript run_all.R
```

Or run the scripts one by one, in order:

| Script | What it does |
|---|---|
| `00_get_data.R` | Downloads PriceCatcher files (Jan 2023 to Dec 2026, about 135 MB, cached in `data/raw/`) and keeps Penang shops and the 9 basket items |
| `01_eda_cafe_cost_index.R` | Cleaning (outliers), descriptive statistics, monthly prices, Café Cost Index by month, district and shop type |
| `02_problem1_kmeans_where_to_buy.R` | Problem 1: K-means clustering |
| `03_problem2_regression_when_prices_rise.R` | Problem 2: linear regression |
| `R/common.R` | Shared settings: packages, the ingredient basket, festival dates |

Packages (installed automatically): `data.table`, `ggplot2`, `arrow`, `cluster`, `scales`.
`data/penang_cafe_prices.csv` is included, so steps 1 to 3 run without downloading anything.

## Data

**PriceCatcher**, Ministry of Domestic Trade and Cost of Living (KPDN), published on data.gov.my under
CC BY 4.0: https://data.gov.my/data-catalogue/pricecatcher

Each record is the price of one item at one shop on one day. The Penang subset used here has 125,327
records from 169 shops in five districts and five shop types (hypermarket, supermarket, *pasar mini*,
*pasar basah* and *kedai runcit*).

Festival dates (Chinese New Year, Hari Raya Aidilfitri, Deepavali, 2023 to 2026) are in `R/common.R`.

## Limitations

- PriceCatcher records shelf prices at shops surveyed by KPDN, not what cafés actually pay. Wholesale and
  bulk prices are not included.
- Shops are not priced every day and some items only appear later (fresh milk in 2024, Milo in July 2025).
- Festival effects are associations, not proof that festivals cause price changes.

## Team

| Name | Role |
|---|---|
| Fatra Al Khawarizmi | Project Lead |
| Guillofrand Mouassami | Data Preparation and EDA |
| Mahmood-Ul-Hasan Shah | Analyst, Problem 1 (K-means) |
| Jihan Aqilah Hartono | Analyst, Problem 2 (Regression) |

## Interactive map (GIS)

`gis/index.html` is a web map of the results, built with MapLibre GL on a street map of OpenStreetMap data.
The tiles come from OpenFreeMap, which is free and needs no key, and the style is our own (`gis/js/basemap.js`). It shows every shop coloured by its
K-means price tier or by the price of one ingredient relative to the Penang median, with the five districts
filled by basket cost. The map data uses the same outlier rule as `01_eda_cafe_cost_index.R`. A time slider steps through the months from 2023 to 2026, and clicking a shop shows
its price history and last known prices.

```
python gis/build_data.py        # build gis/data/shops.geojson and summary.json
python gis/build_geography.py   # only to refresh district outlines and place names from OpenStreetMap
cd gis && python -m http.server 8351
```

Then open http://127.0.0.1:8351 (opening `index.html` directly as a file does not work, because the page loads its data).

| File | What it holds |
|---|---|
| `gis/index.html` | Page structure and the shared icons |
| `gis/css/tokens.css` | Colours, type, spacing and motion values; see `docs/DESIGN_SYSTEM.md` |
| `gis/css/base.css`, `components.css`, `pages.css`, `map.css` | Page frame, shared components, single pages, map page |
| `gis/img/logos/` | Logos of twelve chains, from each chain's own website; trademarks of their owners |
| `gis/js/core.js` | Shared state, data loading, price and basket helpers |
| `gis/js/charts.js` | Dot plots and line charts |
| `gis/js/pages.js` | Overview, trends and ranking pages |
| `gis/js/planner.js` | Shopping planner |
| `gis/js/map.js` | Map layers, filters, search, shop details, comparison |
| `gis/js/basemap.js` | Street map style and tile source |
| `gis/js/marks.js` | Shop markers, drawn as images for the map |
| `gis/js/main.js` | Start-up and navigation |

PriceCatcher has addresses but no coordinates. `gis/data/location_fixes.csv` holds one checked position per shop with its
OpenStreetMap source: 99 shops are exact (the shop, building or house number is mapped) and 70 are approximate (only the
street or area is known), with a radius that covers where the shop can be. Nothing is placed at random: the build stops if a
shop has no entry. `gis/geocode.py` and `geocode_cache.csv` are the older automatic result, kept for reference.

Street map, outlines and place names: © OpenStreetMap contributors (ODbL), tiles by OpenFreeMap © OpenMapTiles. Overview
district shapes: geoBoundaries (CC BY 4.0).
