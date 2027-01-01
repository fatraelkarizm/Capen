# Capen GIS design system

## Idea: the shelf edge

The product answers one question: what does this cost here, compared with elsewhere? In a shop that answer
hangs on the shelf edge as a ticket. So prices hang as tickets on a ruler, and the ruler is drawn to scale.
The brand device is also the chart: the distance between two tickets is the difference in price.

Three rules follow from it.

1. **Headings say the finding**, with the number in it, and not the topic.
2. **Colour carries meaning.** If a colour has no meaning in a place, it is not used there.
3. **Structure comes from space and hairlines**, not from boxes. A filled surface means something is different
   in kind: a calculator, a receipt, advice.

All values live in `gis/css/tokens.css`.

## Colour

| Token | Value | Use |
|---|---|---|
| `--pine` | `#0c3a31` | Header, overview hero |
| `--paper`, `--mist` | `#fff`, `#eff4f2` | Page, quiet bands |
| `--ink`, `--muted` | `#10231f`, `#52635e` | Text, secondary text |
| `--line`, `--edge` | `#d7dfdb`, `#82938d` | Hairlines, control borders (3:1) |
| `--leaf` | `#00705a` | Links, buttons, focus |
| `--best` | `#ffd43a` | The best price, and nothing else |
| `--down`, `--up` | `#00705a`, `#b53719` | Text: cheaper, dearer than the median |

Data marks use a diverging scale: teal `#00856a` (cheaper), grey `#7b8984` (median), vermilion `#d1462a`
(dearer). The teal and vermilion pair passes a colour vision deficiency check (Delta E 10.2). Shops without a
tier are hollow rings, so they do not read as a fourth level. Colour is never the only signal: tiers have
names, and differences have a sign.

Districts use one hue of their own, slate violet, darker for dearer. Dots keep the colour; areas stay in the
background.

## Map

The street map (`gis/js/basemap.js`) is drawn in cool greys, pale greens and blue, so teal, yellow and vermilion only
ever mean a price. More appears as you zoom: towns, main roads and hills first; suburbs and district lines; then
street names, hospitals and malls (from zoom 14); then buildings, food places and house numbers.

| Mark | Meaning |
|---|---|
| Solid dot | One shop at its exact address |
| Dot in a dashed ring | One shop whose street or area is known, not its building |
| Numbered ring | Shops too close to draw apart; the ring is split by tier, or by price against the median |
| Dark pin | The selected shop, exact address |
| Dark ring and dashed circle | The selected shop, approximate; the circle covers where it can be |
| Price ticket | One at a time: the selected shop, else the cheapest. Yellow only for the cheapest |

District tints run from 4% to 27% of one ink, under the sea and the streets, and fade out as you zoom in. Tickets and
district names move to free space, so they do not cover shops. Shop names and prices give way when there is no room.

**Shop marks.** Every shop in a list leads with a mark of one size, so names line up: the logo of its chain (twelve
chains), else a plain market or shop icon. A logo is a white plate, red or dark red where the mark itself is white or
yellow. Marks sit beside a name, never inside a sentence. On the map, logos show above the dot from zoom 14; a logo only
says which chain a shop is, and the dot colour still carries the price. The logos belong to their owners.

## Type

One family, Mona Sans, in two widths.

| Role | Width and weight | Size |
|---|---|---|
| Hero | 75%, 700 | `--t-hero` 42 to 82 px, 100 px on large screens |
| Page title, section title | 75%, 700 | `--t-h1` 36 to 58 px, `--t-h2` 28 to 38 px |
| Prices | 75%, 700, sen raised | set by place |
| Reading text | 100%, 400 to 600 | `--t-l` 18, `--t-m` 16, `--t-s` 14.5 px |
| Axis, captions | 100%, 400 | `--t-xs` 13 px |

Condensed speaks, normal width explains. Text lines stay under about 75 characters.

## Space and layout

Steps: 4, 8, 12, 16, 24, 32, 48, 72, 112 px. Sections are `--block` apart (56 to 112 px). Content is at most
1240 px wide (1440 px on large screens) and aligned left. Corners: 3 px on tickets, 6 px on controls, 14 px on
phone sheets. Only things that float over the map have a shadow.

| Width | What changes |
|---|---|
| 1680 px and up | Larger type, 1440 px page |
| 900 to 1679 px | Top navigation, two-column sections, docked map panel |
| 720 to 899 px | Bottom tabs, one column, map panels become sheets |
| Under 720 px | Ruler turns upright, tables become stacked rows |

## Components

| Component | Where | Notes |
|---|---|---|
| Ruler and tickets | `rail()` in `charts.js` | Tickets that would overlap move apart; the hook still points at the exact price |
| Dot pile | `pile()` | One dot is one shop |
| Dot row | `dotPlot()` | Position on a labelled axis, because the axis does not start at zero |
| Interval plot | `forest()` | Estimate and 95% interval against a zero line |
| Line chart | `lineChart()` | Gaps stay gaps; arrow keys read values |
| Price | `.price` | Small RM, raised sen |
| Best mark | `mark` | Once per list |
| List table | `.list.stack` | Becomes rows on phones |
| Map pane | `.pane` | Docked on desktop, sheet on phones |

## States

- **Hover** only where there is a pointer. **Press** scales to .97. **Focus** is a 3 px outline in `--leaf`.
- **Selected** is shown by weight and an underline as well as colour, and by `aria-pressed` or `aria-current`.
- **Empty** states say what to do next. **Errors** say what failed and what still works.

## Motion

Motion answers an action or shows a difference, and never delays reading.

| Where | What | Time |
|---|---|---|
| Overview, first load | Tickets slide from the cheapest price to their own | 900 ms, once |
| Ingredient change | Dots travel to the new price | 450 ms |
| Map panes and sheets | Slide in, leave faster than they enter | 280 to 380 ms, 200 to 240 ms |
| Navigation marker | Slides to the new page | 260 ms |
| Page change | Fade | 180 ms |
| Festival and trend estimates, first view | Travel from zero to their value | 600 ms, once |
| Planner recommends a different shop | The answer fades in | 220 ms |

With reduced motion turned on, movement is removed and only colour and opacity change.
