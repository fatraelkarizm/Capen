# Capen iteration log

Each entry: what was weak or missing, what we did, and what changed. Newest last.
This log feeds the report's Discussion ("reflection on analytical decisions") and the
AI critical-evaluation section.

---

## Iteration 1 · 2027-01-01 · Reproducibility check

**Gap.** We had never checked that the code reproduces the numbers in `outputs/` from scratch.

**Action.** Ran `Rscript run_all.R` (R 4.6.1) on a clean state.

**Result.** Runs without error; every file in `outputs/` and `figures/` came out byte-identical,
so the results are reproducible (K-means uses `set.seed(24)` in `R/common.R`).

---

## Iteration 2 · 2027-01-01 · Problem 2: p-values were too optimistic

**Gap.** `lm()` assumes independent rows with equal error variance. Neither holds: each shop is
priced on hundreds of days (164 shops, 81,673 training rows), and error spread differs by item.
So the reported p-values (for example 6e-130 for Deepavali) overstated the evidence.

**Action.** In `03_problem2_regression_when_prices_rise.R`:
- Breusch-Pagan test for heteroskedasticity (`lmtest::bptest`).
- Generalised VIF on the main effects (`car::vif`).
- Standard errors clustered by shop, HC1 (`sandwich::vcovCL`), with 95% confidence intervals.
  New outputs: `03_robust_se.csv`, `03_diagnostics.csv`, `03_vif.csv`.

**Result.**
- Breusch-Pagan = 9,829.5, p < 0.001: heteroskedasticity confirmed, so ordinary SEs are invalid.
- Largest adjusted GVIF = 1.06: no multicollinearity problem.
- Clustering inflates SEs 4.3x (median); about 10x for shop-level variables (shop type,
  district), which only vary between shops.
- **Still significant:** Deepavali +2.59% (95% CI 2.18 to 2.99, p = 8e-37); Hari Raya -0.46%
  (p = 0.010); hypermarket -5.6% and supermarket -3.8% vs pasar mini; trends for Nescafe
  (+6.5%/yr), Milo (+5.9%, wide CI 1.0 to 11.1), fresh milk (+3.7%), wheat flour (-4.6%), eggs (-1.9%).
- **No longer significant:** kedai runcit vs pasar mini (+2.2%, p = 0.083), pasar basah
  (p = 0.85), Barat Daya district (p = 0.13), sugar trend (p = 0.22), tea bags trend (p = 0.72).
  Chinese New Year stays not significant (p = 0.059).
- Point estimates are unchanged; only their uncertainty changed. Claims about kedai runcit now
  rest on the descriptive Café Cost Index (RM 88.15 vs RM 73.58), not on a regression p-value.

---

## Iteration 3 · 2027-01-01 · Problem 1: are the three tiers stable?

**Gap.** We chose k = 3 from the elbow and silhouette, but never tested whether the tiers depend
on the random start or on which shops are in the data. The silhouette (0.35) is only moderate,
and the old "sensitivity" step only counted shops at each item threshold without re-clustering.

**Action.** In `02_problem1_kmeans_where_to_buy.R`:
- Adjusted Rand Index (ARI) written out in base R.
- 100 random seeds with `nstart = 1` and with `nstart = 50`.
- 200 bootstrap refits of the shops; every shop gets the tier of its nearest bootstrap centre.
- Silhouette per tier.
- Item-threshold sensitivity now re-clusters at 5, 6 and 7 items and compares tiers by ARI.
  New outputs: `02_stability.csv`, `02_stability_by_tier.csv`, `figures/02_stability.png`;
  `02_shop_tiers.csv` gains `tier_stability` and `silhouette` per shop.

**Result.**
- One random start is not enough: only 64 of 100 single-start runs match the final tiers
  (mean ARI 0.953). With `nstart = 50`, all 100 seeds give identical tiers (ARI 1.000). This
  justifies `nstart = 50`.
- Bootstrap mean ARI 0.881 (5th percentile 0.732); 90.5% of shops keep their tier in at least
  90% of refits. Premium is the most stable (99.3%), Budget the least (93.8%).
- Silhouette: Budget 0.46 (well separated), Mid-range 0.31 and Premium 0.29 (overlapping). One
  Mid-range shop has a negative silhouette. Honest reading: the tiers are a useful banding of
  a continuous price scale, not sharply separated groups.
- Item threshold: ARI 0.909 (5 items, 111 shops) and 0.959 (7 items, 88 shops) vs the final
  6-item model. The result does not hinge on the threshold.

---

## Iteration 4 · 2027-01-01 · Bug: PCA chart coloured the wrong shops

**Gap (found while writing iteration 3).** `merge(wide, ord, by = "cluster")` re-sorted `wide` by
cluster, but the matrix `m` kept the original shop order. `figures/02_clusters_pca.png` plotted
`m`'s coordinates with `wide`'s tiers, so many points had the wrong colour.

**Action.** Replaced the `merge()` with an update join
(`wide[ord, tier := i.tier, on = "cluster"]`), which keeps the row order.

**Result.** Tier of every shop is identical before and after (checked by diffing
`02_shop_tiers.csv`); only the PCA figure changed, and it now shows the tiers correctly.
Lesson: after a data.table `merge()`, do not assume row order is kept.

---

## Iteration 5 · 2027-01-01 · Map: shop locations

**Gap.** PriceCatcher has addresses but no coordinates. The first geocoder searched by address
first, so "Jalan Sungai Dua" landed mid-street and Lotus's Sungai Dua was about 900 m off.
Tesco stores still carry their pre-2021 name.

**Action.** Geocoder now searches the shop name first (Tesco searched as Lotus's) and only accepts
a shop/amenity hit; hand-checked coordinates in `gis/data/location_fixes.csv` override it (the
seven Lotus's stores, from OpenStreetMap).

**Result.** Shops placed by name rose from 25 to 56 (+7 checked); 46 shops still fall back to
the district centre and are flagged "location approximate" on the map.

---

## Iteration 6 · 2027-01-01 · Report: length

**Gap.** With Problem 1 and Problem 2 written, the body is already 21 pages; Discussion, AI
declaration and References are still to come. The brief recommends 12–20 pages excluding
appendices.

**Action (planned).** Move long code listings and console output to Appendix B, shrink some
figures to half width, and keep only the key tables in the main text.

---

## Iteration 7 · 2027-01-01 · Website: from "look at data" to "decide what to buy"

**Gap.** The map showed prices, but a café owner still had to work out the answer to the real
question themselves: "I need eggs, sugar, creamer and Nescafe: where do I buy them cheapest?"

**Action.** New landing page **Shopping planner** (`gis/index.html`, `#plan`):
- tick items and quantities; filter by district, shop type and how recent a price must be;
- "Use my location" (browser geolocation, nothing is sent anywhere) with a distance slider;
- results: typical Penang cost of the list, the cheapest single shop that has everything, the
  cheapest total if you split the list across shops (and how many shops that means), and the
  cheapest shop per item with two runners-up; every row opens the shop on the map.
- On the map, a **Near me** button ranks the cheapest shops for the chosen item within the same
  distance and shows the distance to each.

**Result.** Example from Sungai Dua (eggs, sugar, creamer, Nescafe, one each): typical cost
RM 41.82; cheapest one-stop shop Lotus's Sungai Dua at 585 m, RM 36.88 (save 12%); splitting
across 2 shops RM 36.62. Prices are the last recorded shelf price within the chosen window, so
the page says to check the shop before a big purchase.

---

## Iteration 8 · 2027-01-01 · Website: executive framing

**Gap.** The pages answered questions one at a time; a stakeholder landing on the site had no
single screen with the headline numbers and the action to take.

**Action.** New landing page **Executive overview**: an actionable takeaway (hypermarket vs
kedai runcit basket saving, and the per-unit saving from the top-3 suppliers of the chosen
item), four KPI cards (Café Cost Index, lowest price, shops covered, max district gap), basket
cost by district (click to open that district on the map) and by shop type, a K-means tier
donut, and the top 5 suppliers. **Shop ranking** became **Supplier ranking & savings**: top 10
cheapest suppliers for the chosen item vs the Penang median, with search, and a procurement
savings calculator (weekly volume → monthly and annual saving). One item picker now drives all
pages and the map.

**Result.** Example: Nescafe 200g, 25 units a week, cheapest supplier Econsave Cash & Carry Raja
Uda (RM 19.40 vs median RM 22.65) → about RM 352 a month, RM 4,225 a year. Savings assume the
latest recorded shelf price holds.

---

## Iteration 9 · 2027-01-01 · Website: fewer, clearer pages

**Gap.** Eight pages, several saying the same thing: *Decisions* repeated the takeaways of the
*Executive overview*; *Festivals* was one more answer to "when do prices move", already the topic
of *Price trends*. Emoji were used as icons, which render differently on every device.

**Action.** Merged *Decisions* into the Executive overview as a "What to do" section of six
action cards, and *Festivals* into **Trends & festivals** (festival verdict cards above the
charts). Old links `#dec` and `#fest` still open the merged pages. Every emoji and arrow glyph
was replaced by inline SVG line icons; cards got a light shadow and hover lift. Kept separate on
purpose: *Shopping planner* (a whole list) vs *Supplier ranking* (one item, with the savings
calculator).

**Result.** Six pages: Executive overview, Shopping planner, Price map, Trends & festivals,
Supplier ranking, Data & method. No emoji left in the page.

---

## Iteration 10 · 2027-01-01 · Website: map page decluttered

**Gap.** The map page had four fixed columns (menu, filters, map, insights), all with hard
borders; the map was squeezed in the middle, the insights column stacked five blocks, and the
warm district colours fought with the red/amber/green shop dots.

**Action.** The map is now full-bleed with floating cards (rounded, soft shadow). Filters are
closed by default and open as a floating drawer from a `Filters` button that shows how many
filter groups are active. The insights card shows only the basket KPI with its change vs the
previous month, one "best value" insight, and a tab switcher (Cheapest | By shop type | By
district). District fill changed to a neutral-to-teal scale so the shop dots stand out; the
map view is padded so Penang is not hidden behind the insights card.

**Result.** The map takes the whole content area; checked with filters open and closed, all
three tabs, and no console errors.

---

## Iteration 11 · 2027-01-01 · Website: map reads at a glance

**Gap.** District names and prices were plain map text that blended into the basemap, and the
best shop for the chosen item was only visible in the side list.

**Action.** District fill back to a warm cheap-to-dear scale (green → yellow → orange); each
district gets a white label card with its name and price, and the cheapest one is tagged
"Lowest cost" (click a card to filter the map to that district). A pin callout card sits on the
map next to one shop: the clicked shop (with "Top 10 best value" or its rank), otherwise the
cheapest shop near you when location is on ("Cheapest near you · 2.4 km"), otherwise the
cheapest shop in Penang. Clicking the callout opens the shop's details.

**Result.** Checked from a point in Sungai Dua: the callout shows Mydin Hypermarket Bukit Jambul,
RM 10.49 for a tray of eggs, 2.4 km away; Seberang Perai Selatan carries the "Lowest cost" tag.

---

## Iteration 12 · 2027-01-01 · Website: sharper price comparison, no new panels

**Gap.** The map's cheapest list only ranked one item, gave a bare price with no reference, and
a shop missing some items could look cheap on a basket simply because fewer prices were added up.

**Action.** In the insights card's *Cheapest* tab: a `Per item | Basket total` toggle. *Per item*
shows each shop's price with its difference from the Penang median (e.g. −RM 1.85). *Basket
total* ranks the top 5 one-stop shops on the 8-item Café Cost Index basket (Milo excluded, as in
the index), each with its difference from the market basket and an `n/8 items` badge; shops with
every item rank first, and a partial basket is compared with the market price of the same items
only. The basket KPI already shows the change vs the previous month.

**Result.** Basket total, last 3 months: Econsave Cash & Carry Raja Uda RM 70.05 (8/8), −RM 10.85
vs the market basket of RM 80.90, followed by four Lotus's hypermarkets at RM 70.41–70.88.

---

## Iteration 13 · 2027-01-01 · Website: price range and quick compare

**Gap.** The basket KPI gave one number with no sense of spread, and comparing two candidate
shops meant opening one, remembering its prices, then opening the other.

**Action.** Under the basket KPI, a range line: cheapest and dearest basket by shop type
(Hypermarket RM 73.58 to Kedai Runcit RM 88.15) on a small green-to-red bar. In a shop's detail
panel, a `+ Compare` button picks that shop; clicking a second shop opens a small compare card
over the map: price of the chosen item, 8-item basket total with `n/8` badge, tier and district,
the cheaper cell highlighted, and one line saying which shop is cheaper by how much. Basket
totals are only highlighted when both shops have all 8 items. The card closes with its X.

**Result.** JMS Pemborong vs Lotus's Sungai Dua for eggs: RM 10.15 vs RM 10.75, JMS cheaper by
RM 0.60; baskets not compared because Lotus's Sungai Dua has 7 of 8 items recorded.

---

## Iteration 14 · 2027-01-01 · Report: Discussion, AI declaration, references

**Gap.** The report had no Discussion, AI Usage Declaration, References or appendix, all required
by the brief (Section 6.1).

**Action.** Wrote Section 4 (key findings, limitations, reflection on decisions, drawn from
iterations 1–4 of this log), Section 5 (declaration table; critical evaluation with two cases
for Problem 1 and three for Problem 2), 16 APA references, and Appendix A (files and how to
reproduce).

**Result.** Report complete in content: 27 pages including cover and Appendix A; still over the
20-page guide, so trimming (iteration 6 plan) is the next step. The AI-evaluation cases must be
checked by the group against what each member actually did before submission.

---

## Iteration 15 · 2027-01-01 · Report: trimmed to the page guide

**Gap.** The main text ran to about 25 pages (cover and appendices excluded); the brief
recommends 12–20.

**Action.** Moved all nine code and console-output blocks from Sections 1–3 to a new Appendix B
(each place in the text now says "Code: Appendix B.n"), keeping only the one-line model formula
in Section 3.4. Figures scaled down (full 64%, half 46% of the text width), the forced page
breaks before Sections 3 and 4 removed, line height 1.3 → 1.22 and table cell padding reduced.
Font sizes (Calibri 12pt, tables 12pt) unchanged, so the A02 format is kept.

**Result.** Main text from Introduction to the end of References: 20 pages (pages 2–21 of the
PDF); cover, Appendix A and Appendix B come on top of that.

---

## Iteration 16 · 2027-01-02 · Website: uncleaned prices on the map

**Gap.** `gis/build_data.py` read the raw price file, so the map skipped the outlier rule used in the
analysis (below half or above twice the item's median). The site showed fresh milk at RM 88.50 at Sugo
Fresh Supermarket BM in December 2026, a price the R scripts remove as a typing error.

**Action.** Applied the same rule in `gis/build_data.py` and rebuilt the map data. Before the change, a
rebuild gave files identical to the published ones, so every difference comes from this fix.

**Result.** Two shop-month prices removed (fresh milk RM 88.50; eggs RM 4.30 at Tesco Bukit Mertajam, April
2023) and one corrected (margarine at Billion Seberang Jaya, March 2026: RM 8.69 to RM 8.79). The Penang
fresh milk median for December 2026 moves from RM 8.49 to RM 8.44. No file in `outputs/` changes.

---

## Iteration 17 · 2027-01-02 · Website: usability, phones and honest charts

**Gap.**
- Nothing appeared until the map had loaded, and a blocked map library left every page blank.
- The time slider was labelled Jan to Dec, but it covers 48 months from 2023 to 2026.
- Basket costs were drawn as bars on a cut axis, so a 10% gap between districts looked about 2.7 times as big.
- Sugar and tea bags were shown with a coloured yearly trend although neither is significant (iteration 2).
- On a phone the menu took a sixth of the width, and tables and map controls ran off the screen.
- Choosing "All ingredients" on the overview or ranking page jumped to the map.

**Action.** Split the 1,108-line page into HTML, CSS and six JavaScript files. The map loads only when opened,
with a plain background if the basemap is down. The slider shows years at their real position. Bars became
dot plots on a labelled RM 70 to 90 axis. Trends whose 95% interval includes zero read "no clear trend", and
festival cards show their interval. Phones get bottom tabs, bottom sheets and stacked tables. "All
ingredients" now updates the page in place, ranking the 28 shops with a recent price for all 8 items.
Table rows, districts and shop lists can be opened with the keyboard.

**Result.** Checked at 1440, 1024 and 375 px wide, with the map library, the basemap and the data file each
blocked in turn: no console errors in normal use and no sideways scrolling at 375 px. The ranking page on a
phone is 3,984 px long instead of 10,645 px.

---

## Iteration 18 · 2027-01-02 · Website: one visual language

**Gap.** The site worked but looked like a stock dashboard: a sidebar, grids of similar cards, an icon next
to every heading, and green to red colours that are hard to tell apart with red-green colour blindness. The
map buried the price list under floating panels. The compare card added up different ingredients for each
shop, so it could show the dearer shop with the lower total. The overview said every shop sells sugar at
RM 2.85, but 3 of 136 charge RM 2.84.

**Action.** Redesigned all six pages around one idea, prices hanging on a shelf-edge ruler drawn to scale. The
system is written down in `docs/DESIGN_SYSTEM.md`. Price tiers now run teal, grey, vermilion, checked with a
colour vision simulation. Yellow marks the best price only. The map has a docked panel for the list, filters
and shop details. The compare card only adds up ingredients that both shops priced in the last 3 months. The
method page shows the cluster profiles, the choice of k, the stability test and the prediction errors, read
from `outputs/`.

**Result.** No analysis result changed: `shops.geojson` is identical after a rebuild, and `summary.json` only
gains four keys. Checked at 1920, 1440, 1024, 768, 390 and 320 px wide, with the map library and the basemap
each blocked. No text on the six pages fell below the WCAG AA contrast ratio at 1440 px.

---

## Iteration 19 · 2027-01-02 · Website: a real street map, and shops where they really are

**Gap.** The map was a pale background under strong district colours, with no useful streets, places or landmarks.
Worse, many shops were not where the map said. 95 of 169 had no coordinates of their own and were drawn at a random
offset from the centre of their postcode, area or district. Of the 74 that had been located, several were wrong: Pasar Mini
Tmn Perai was 28 km off, and Agrobazaar Rakyat was in Tasek Gelugor instead of Sungai Ara.

**Action.** Looked up every shop again from its PriceCatcher address in OpenStreetMap (shops, markets, buildings,
house numbers, streets, estates). `gis/data/location_fixes.csv` now has one position per shop with its source and a
precision: 99 exact, 70 approximate with a radius. The random offsets are gone, and the build stops if a shop has no
position. The street map now uses OpenFreeMap vector tiles (OpenStreetMap data, no key) in our own style. Shops
that would overlap merge into numbered rings, district tints are light and fade with zoom, and search also finds
streets, areas and towns.

**Result.** Prices, tiers and price index are identical for all 169 shops, and `summary.json` is byte-identical. 76
shops moved by more than 1 km, so "Near me" distances and the planner's distance filter now give different, more
accurate answers. The example distances in iteration 7 predate this. Nine shops near the Timur Laut and Barat Daya line
fall just across it on the map; they keep the district KPDN lists. Checked at 1920, 1440, 1024 and 375 px wide, and
with the tile server blocked. Street names and landmarks start at zoom 14, because the tiles do not carry them earlier.

---

## Iteration 20 · 2027-01-02 · Website: chain logos

**Gap.** Chain shops looked the same as independent ones in lists and on the map.

**Action.** Added the logos of nine chains to `gis/img/logos/`, taken from each chain's own website. They show
beside shop names, in the shop panel, and on the map from zoom 14, above the dot so the price colour stays visible.
The chain is read from the shop name (`BRANDS` in `gis/js/core.js`).

**Result.** 35 of 169 shops carry a logo. JMS, Billion and Sugo have none, because no official website was found.
Independent shops and markets have none. The logos are trademarks of their owners; permission to reuse them has not
been asked.

---

## Iteration 21 · 2027-01-02 · Website: shop marks, three more chains, small motion

**Gap.** Logos were too small to read, sat in the middle of sentences, made names start at different places in lists,
and the selected shop's logo hid under its map ticket. On phones that ticket also hid under the shop sheet.

**Action.** Lists now lead with a mark of one size: the chain logo, else a market or shop icon. Removed logos from
running text. Added Billion, JMS and Mercato from their own websites, and used the compact official icons for
99 Speedmart, Econsave and TF Value-Mart. The map ticket carries the logo, and is not drawn on phones while the shop
sheet is open. Festival and trend estimates travel from zero the first time they are seen, and the planner's answer
fades in when it changes.

**Result.** 46 of 169 shops carry a logo. No official logo could be loaded for Sugo, Gama, C-Mart or Agrobazaar (their
sites did not respond or refused), so they have the plain icon. The official JMS site lists two branches; the logo is
shown for all seven shops named JMS. No horizontal overflow or broken image at 320, 390, 768, 1024, 1440 and 1920 px.
