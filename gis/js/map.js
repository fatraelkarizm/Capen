// Price map: dots per shop, district fill, filters, price lists, shop details and comparison.
import { $, ALL, COL, DIST_INK, DIST_TINT, S, TIERS, TIER_COL, basketAt, basketItems, db, dirClass, distTxt, icon, km, labelSpot, lastPrice, locate, medianNow, mlabel, pctVs, plural, price, rampStep, rm, shop, signed, sorted, tier, tintRamp, typeName, vsMedian, logo, logoSrc, BRANDS, PLATE } from './core.js';
import { dotPlot, lineChart, sparkPath } from './charts.js';
import { PLAIN, style } from './basemap.js';
import { circle, paint, ratio } from './marks.js';

const LIB = 'https://unpkg.com/maplibre-gl@5.6.0/dist/maplibre-gl';
const WIDE = [[98.7, 4.3], [102.1, 6.5]];      // how far the map can be dragged
const narrow = () => innerWidth < 900;
const shortDist = d => narrow() ? d.replace('Seberang Perai', 'SP') : d;

let map = null, ready = null;      // ready: promise, set the first time the map page opens
let outlines = null;               // detailed district outlines, only needed by the map
let feats = [], rankOpen = false, callout = null, meMarker = null, hover = null, chooser = null;

// Short message over the map; without text it goes away
let noticeTimer;
function notice(text, ms) {
  clearTimeout(noticeTimer);
  $('map-msg').hidden = !text; $('map-msg').textContent = text ?? '';
  if (ms) noticeTimer = setTimeout(notice, ms);
}

// ---------- loading ----------
// The library and street map load only when the map is opened, so the other pages never wait for them
export function ensureMap() {
  return ready ??= (async () => {
    notice('Loading map…');
    const css = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: LIB + '.css' });
    document.head.prepend(css);
    const json = u => fetch(u).then(r => { if (!r.ok) throw new Error(`${u}: ${r.status}`); return r.json(); });
    const [, shapes] = await Promise.all([
      window.maplibregl ?? new Promise((ok, no) => document.head.append(Object.assign(document.createElement('script'), { src: LIB + '.js', onload: ok, onerror: no }))),
      json('data/district_outlines.geojson').catch(() => db.B),
      document.fonts?.load('700 18px "Mona Sans"').catch(() => null),
    ]);
    outlines = shapes;
    map = new maplibregl.Map({ container: 'map', bounds: penang(), fitBoundsOptions: { padding: pad() }, style: style(), minZoom: 8, maxZoom: 18.4, maxBounds: WIDE,
      dragRotate: false, pitchWithRotate: false, touchPitch: false, fadeDuration: 180, attributionControl: { compact: true } });
    map.touchZoomRotate.disableRotation(); map.keyboard.disableRotation();
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');
    map.addControl({ onAdd: () => home(), onRemove() {} }, 'bottom-right');
    map.addControl(new maplibregl.ScaleControl({ maxWidth: 90 }), 'bottom-right');
    map.on('styleimagemissing', e => { const img = paint(e.id); if (img && !map.hasImage(e.id)) map.addImage(e.id, img, { pixelRatio: ratio }); });
    await new Promise(ok => {
      map.once('load', ok);
      // No street map (offline, or the tile server is down): keep the districts and shops on a plain background
      const plain = () => { if (!map.getSource('shops') && map.getSource('osm')) { map.setStyle(PLAIN); map.once('styledata', ok); } };
      const slow = setTimeout(plain, 12000);
      map.once('load', () => clearTimeout(slow));
      map.on('error', e => { console.warn('Map:', e.error?.message ?? e); if (e.sourceId === 'osm' && !e.tile) plain(); });
    });
    addLayers();
    addLogos();
    new ResizeObserver(() => map.resize()).observe($('map'));
    if (map.getSource('osm')) notice(); else notice('The street map is not responding. Shops, districts and prices still work.', 7000);
    render();
    return map;
  })().catch(err => {
    console.error(err);
    ready = null;
    $('map-msg').hidden = false;
    $('map-msg').innerHTML = 'The map could not load. Check your connection, then <button type="button" class="link" id="map-retry">try again</button>. The price lists still work.';
    $('map-retry').onclick = () => ensureMap();
    throw err;
  });
}
// Button that goes back to the whole state
function home() {
  const el = Object.assign(document.createElement('div'), { className: 'maplibregl-ctrl maplibregl-ctrl-group ctrl-home', innerHTML: `<button type="button" aria-label="Show all of Penang" title="Show all of Penang">${icon('extent')}</button>` });
  el.firstChild.onclick = () => map.fitBounds(penang(), { padding: pad() });
  return el;
}
function penang(district) {
  const b = [180, 90, -180, -90], add = ([x, y]) => { b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); };
  for (const f of db.B.features) if (!district || f.properties.district === district)
    (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates).forEach(p => p[0].forEach(add));
  return b;
}
// Room taken by whatever floats over the map, so its content is centred in what is left
function pad() {
  if (narrow()) {
    const sheet = ['shop', 'insights'].find(isOpen);
    return { top: isOpen('shop') || S.cmp ? 200 : 150, left: 24, right: 24, bottom: sheet ? Math.max(24, $(sheet).offsetHeight - 66) : S.cmp ? $('cmpcard').offsetHeight + 24 : 24 };
  }
  return { top: 44, left: $('stage').offsetWidth < 760 ? 170 : 60, right: $('stage').offsetWidth < 760 ? 24 : 60, bottom: 32 };   // small stage: keep the island clear of the legend
}

// ---------- layers ----------
const EMPTY = { type: 'FeatureCollection', features: [] };
const byZoom = (...stops) => ['interpolate', ['linear'], ['zoom'], ...stops];
const count = band => ['+', ['case', ['==', ['get', 'band'], band], 1, 0]];
const LAYERS = { 'ly-d': ['d-fill', 'd-halo', 'd-line', 'd-name'], 'ly-s': ['shops', 'f-area', 'f-edge', 'focus', 'logos'] };

// Chain logos above the dots once streets are in view. Colour under them still shows the price
function addLogos() {
  const plates = Object.keys(BRANDS).map(b => new Promise(done => {
    const img = new Image();
    img.onload = () => {
      const w = 52, h = 24, c = Object.assign(document.createElement('canvas'), { width: w * ratio, height: h * ratio }), g = c.getContext('2d');
      g.scale(ratio, ratio); g.beginPath(); g.roundRect(.5, .5, w - 1, h - 1, 3);
      g.fillStyle = PLATE[b] || '#fff'; g.fill(); g.strokeStyle = '#b9c4c0'; g.stroke();
      const k = Math.min((w - 8) / img.naturalWidth, (h - 6) / img.naturalHeight), iw = img.naturalWidth * k, ih = img.naturalHeight * k;
      g.drawImage(img, (w - iw) / 2, (h - ih) / 2, iw, ih);
      map.addImage(`logo|${b}`, g.getImageData(0, 0, c.width, c.height), { pixelRatio: ratio });
      done();
    };
    img.onerror = done;          // a missing logo only means a plain dot
    img.src = logoSrc(b);
  }));
  Promise.all(plates).then(() => map.addLayer({ id: 'logos', type: 'symbol', source: 'shops', minzoom: 14, filter: ['all', ['!', ['has', 'point_count']], ['has', 'logo']],
    layout: { 'icon-image': ['get', 'logo'], 'icon-anchor': 'bottom', 'icon-offset': [0, -13], 'icon-padding': 1, visibility: $('ly-s').checked ? 'visible' : 'none' } }));
}

function addLayers() {
  const under = id => map.getLayer(id) ? id : undefined;
  const text = !!map.getStyle().glyphs;          // the plain fallback has no fonts for map labels
  // Districts: a light tint over the land, under the sea and the streets, that clears as you zoom in
  map.addSource('districts', { type: 'geojson', data: outlines });
  map.addSource('d-names', { type: 'geojson', data: EMPTY });
  map.addLayer({ id: 'd-fill', type: 'fill', source: 'districts', filter: ['has', 'district'], paint: { 'fill-color': DIST_INK, 'fill-opacity': 0, 'fill-antialias': false } }, under('water'));
  const border = text ? { filter: ['has', 'border'] } : {};      // on the plain background the whole coast is drawn
  map.addLayer({ id: 'd-halo', type: 'line', source: 'districts', ...border, layout: { 'line-join': 'round' }, paint: { 'line-color': '#fff', 'line-opacity': .65, 'line-width': byZoom(9, 3, 14, 7) } }, under('one-way'));
  map.addLayer({ id: 'd-line', type: 'line', source: 'districts', ...border, layout: { 'line-join': 'round' }, paint: { 'line-color': DIST_INK, 'line-opacity': .75, 'line-width': byZoom(9, 1.1, 14, 2), 'line-dasharray': [5, 2] } }, under('one-way'));
  const nameLayer = text && { id: 'd-name', type: 'symbol', source: 'd-names', filter: ['has', 'name'], maxzoom: 12.2, layout: {
    'text-field': ['format', ['get', 'short'], { 'font-scale': .82 }, '\n', {}, ['get', 'cost'], { 'text-font': ['literal', ['Noto Sans Bold']] }, ['get', 'note'], { 'font-scale': .78 }],
    'text-font': ['Noto Sans Regular'], 'text-size': byZoom(8, 13, 11, 17), 'text-line-height': 1.15, 'text-max-width': 12, 'text-padding': 3, 'text-variable-anchor': ['center', 'top', 'bottom', 'left', 'right'], 'text-radial-offset': .8 },
    paint: { 'text-color': '#37336a', 'text-halo-color': 'rgba(255,255,255,.92)', 'text-halo-width': 1.8, 'text-opacity': byZoom(11.4, 1, 12.2, 0) } };

  // Shops that would overlap are drawn as one ring until there is room to tell them apart
  map.addSource('shops', { type: 'geojson', data: EMPTY, maxzoom: 20, cluster: true, clusterRadius: 40, clusterMaxZoom: 19,
    clusterProperties: { less: count('less'), mid: count('mid'), more: count('more'), none: count('none'), min: ['min', ['get', 'p']], best: ['max', ['get', 'best']] } });
  const priced = ['concat', 'RM ', ['number-format', ['get', 'min'], { locale: 'en-MY', 'min-fraction-digits': 2, 'max-fraction-digits': 2 }]];
  const label = one => ['case', ['has', 'point_count'], ['case', ['<', ['get', 'min'], 1e5], ['concat', 'from ', priced], ''], one];
  map.addLayer({ id: 'shops', type: 'symbol', source: 'shops', layout: {
    'icon-image': ['case', ['has', 'point_count'], ['concat', 'mix|', ['get', 'point_count'], '|', ['get', 'less'], '|', ['get', 'mid'], '|', ['get', 'more'], '|', ['get', 'none']], ['get', 'art']],
    'icon-size': byZoom(9, ['case', ['has', 'point_count'], .86, .74], 12, ['case', ['has', 'point_count'], 1, .88], 16, ['case', ['has', 'point_count'], 1, 1.15]), 'icon-allow-overlap': true, 'icon-padding': 1,
    ...(text && { 'text-field': ['step', ['zoom'], label(['get', 'near']), 13.2, label(['get', 'mid-label']), 14.6, label(['get', 'full'])],
      'text-font': ['Noto Sans Bold'], 'text-size': byZoom(9, 11, 16, 13), 'text-max-width': 9, 'text-line-height': 1.2, 'text-optional': true, 'text-padding': 3,
      'text-variable-anchor': ['top', 'right', 'left', 'bottom'], 'text-radial-offset': ['case', ['has', 'point_count'], 1.9, 1.15], 'text-justify': 'auto' }) },
    paint: { 'text-color': '#10231f', 'text-halo-color': 'rgba(255,255,255,.95)', 'text-halo-width': 1.6 } });

  // The selected shop and the one it is compared with are never hidden inside a ring
  map.addSource('area', { type: 'geojson', data: EMPTY });
  map.addSource('focus', { type: 'geojson', data: EMPTY });
  map.addLayer({ id: 'f-area', type: 'fill', source: 'area', paint: { 'fill-color': '#10231f', 'fill-opacity': .05 } }, under('one-way') && 'd-halo');
  map.addLayer({ id: 'f-edge', type: 'line', source: 'area', paint: { 'line-color': '#10231f', 'line-width': 1.6, 'line-opacity': .7, 'line-dasharray': [3, 2.5] } }, under('one-way'));
  map.addLayer({ id: 'focus', type: 'symbol', source: 'focus', layout: { 'icon-image': ['get', 'art'], 'icon-anchor': ['get', 'anchor'], 'icon-allow-overlap': true, 'icon-size': byZoom(9, .9, 12, 1) } });

  if (nameLayer) map.addLayer(nameLayer);
  if (nameLayer) map.addLayer({ id: 'capital', type: 'symbol', source: 'd-names', filter: ['has', 'town'], maxzoom: 12.2, layout: { 'text-field': ['get', 'town'], 'text-font': ['Noto Sans Bold'], 'text-size': 14, 'text-allow-overlap': true }, paint: { 'text-color': '#26343c', 'text-halo-color': 'rgba(255,255,255,.95)', 'text-halo-width': 1.7 } });      // last, so its place is settled first

  // ---------- pointer ----------
  const at = (p, r) => {
    const ids = ['focus', 'shops', 'd-name'].filter(l => map.getLayer(l)), hit = map.queryRenderedFeatures([[p.x - r, p.y - r], [p.x + r, p.y + r]], { layers: ids });
    const gap = f => { if (f.layer.id === 'd-name') return 999; const q = map.project(f.geometry.coordinates); return Math.hypot(q.x - p.x, q.y - p.y); };
    return hit.sort((a, b) => gap(a) - gap(b))[0];
  };
  hover = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 16, className: 'hover-tip' });
  let over = null;
  map.on('mousemove', e => {
    const f = at(e.point, 1), key = f && (f.properties.code ?? f.properties.cluster_id ?? f.properties.name);
    if (key === over) return;
    over = key; map.getCanvas().style.cursor = f ? 'pointer' : '';
    if (!f || f.layer.id === 'd-name' || f.properties.code === +callout?.getElement().dataset.shop) return hover.remove();
    hover.setLngLat(f.geometry.coordinates).setHTML(f.properties.point_count ? `<b>${f.properties.point_count} shops</b><br>Select to zoom in` : tip(f.properties.code)).addTo(map);
  });
  map.on('mouseout', () => { over = null; hover.remove(); });
  map.on('click', e => {
    const f = at(e.point, matchMedia('(pointer:coarse)').matches ? 12 : 2);
    hover.remove();
    if (!f) { if (S.sel && !S.cmp) closeShop(); return; }
    if (f.layer.id === 'd-name') return goDistrict(f.properties.name);
    if (f.properties.point_count) return openGroup(f);
    showShop(f.properties.code); reveal(shop(f.properties.code));
  });
  map.on('zoomstart', () => chooser?.remove());
  const settle = () => { callout?.settle(); placeNames(); };
  map.on('moveend', settle); map.on('idle', settle);
  map.on('sourcedata', e => { if (e.sourceId === 'shops' && e.isSourceLoaded && e.sourceDataType !== 'metadata') requestAnimationFrame(settle); });
  if (S.me) placeMe();
}
function tip(code) {
  const f = shop(code), p = f.properties, v = priceAt(f);
  return `<b>${p.name}</b><br>${typeName(p.type)}, ${p.tier.toLowerCase()}${v == null ? '' : `<br>${S.item}: ${rm(v)}`}${p.radius ? '<br>Approximate location' : ''}`;
}
// Zoom until the ring splits. Shops at one and the same address never split, so list them instead
async function openGroup(f) {
  const src = map.getSource('shops'), id = f.properties.cluster_id, all = await src.getClusterLeaves(id, 200, 0), [a] = all;
  const same = all.every(l => metres(l.geometry.coordinates, a.geometry.coordinates) < 12);
  if (!same) return map.easeTo({ center: f.geometry.coordinates, zoom: Math.min(18, await src.getClusterExpansionZoom(id) + .2), padding: pad(), duration: 650 });
  const p = shop(a.properties.code).properties;
  chooser?.remove();
  chooser = new maplibregl.Popup({ closeButton: false, offset: 20, maxWidth: '280px', className: 'choose' }).setLngLat(f.geometry.coordinates)
    .setHTML(`<p>${plural(all.length, 'shop')} ${p.radius ? 'known only to be' : 'here'}${p.place ? `${p.radius ? ` ${inOn(p.place)}` : ','} ${p.place}` : ''}</p>${all.map(l => { const s = shop(l.properties.code), v = priceAt(s); return `<button type="button" data-shop="${l.properties.code}">${logo(s.properties)}<span class="who">${s.properties.name}</span><small>${v == null ? s.properties.tier : rm(v)}</small></button>`; }).join('')}`).addTo(map);
}
const metres = ([a, b], [c, d]) => 111195 * Math.hypot((a - c) * Math.cos(b * Math.PI / 180), b - d);
const inOn = place => /^(Jalan|Lorong|Lebuh|Lebuhraya|Persiaran|Tingkat|Medan) /.test(place) ? 'on' : 'in';

// Closest view that still shows where the shop can be: the street for an exact address, the whole circle otherwise
const closeUp = f => { const r = f.properties.radius; return r ? Math.max(11.5, Math.min(16, Math.log2(156543 * Math.cos(5.35 * Math.PI / 180) * (narrow() ? 110 : 175) / r))) : 16.2; };
// After a click on the map: move only as far as needed to see the shop beside the panels
function reveal(f) {
  const c = f.geometry.coordinates, p = map.project(c), box = pad(), { width, height } = map.getContainer().getBoundingClientRect(), z = map.getZoom();
  const seen = p.x > box.left && p.x < width - box.right && p.y > box.top + 60 && p.y < height - box.bottom;
  if (z < 12 || !seen) map.easeTo({ center: c, zoom: z < 12 ? Math.min(14, closeUp(f)) : z, padding: box, duration: 650 });
}
function placeMe() {
  if (!map) return;
  meMarker?.remove();
  meMarker = new maplibregl.Marker({ element: Object.assign(document.createElement('div'), { className: 'me', title: 'You are here' }) }).setLngLat([S.me.lon, S.me.lat]).addTo(map);
}

// ---------- panels ----------
// On wide screens the price list is always there, and filters or shop details slide over it.
// On phones every panel is a sheet, one at a time.
const SHEETS = ['filters', 'insights', 'legend', 'shop'];
const isOpen = id => $(id).classList.contains('open');
function panel(id, on) {
  if (on) for (const x of narrow() ? SHEETS : ['filters', 'shop']) if (x !== id) $(x).classList.remove('open');
  $(id).classList.toggle('open', on);
  for (const b of document.querySelectorAll('[data-panel]')) b.setAttribute('aria-expanded', isOpen(b.dataset.panel));
  // What is covered should not be reachable with the Tab key
  $('insights').inert = !narrow() && (isOpen('filters') || isOpen('shop'));
}

// ---------- rendering ----------
// Diverging colour: 0.85 of the Penang median is teal, 1 is grey, 1.15 is vermilion
function ratioColour(r) {
  const x = Math.max(-1, Math.min(1, (r - 1) / .15)), a = [176, 186, 182], b = x < 0 ? [0, 133, 106] : [209, 70, 42];
  return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * Math.abs(x))).join(',')})`;
}
const priceAt = f => f.properties.prices[S.item]?.[S.t] ?? null;
const visible = ({ properties: p }) => S.f.tier.has(p.tier) && S.f.type.has(p.type) && S.f.district.has(p.district);

// Which side of the median a shop is on, for the rings. In the item view, within 2% counts as typical
const band = (f, p, med) => S.mode === 'tier' ? { Budget: 'less', 'Mid-range': 'mid', Premium: 'more' }[f.properties.tier] ?? 'none' : p / med < .98 ? 'less' : p / med > 1.02 ? 'more' : 'mid';

export function render() {
  const { D, G, B } = db, med = D.median[S.item][S.t];
  feats = G.features.filter(f => visible(f) && (S.mode === 'tier' || (priceAt(f) != null && med != null)));
  // District tint: basket cost (tier view) or median item price of the shops shown this month (item view)
  const dval = {};
  if (S.mode === 'tier') D.cci_district.forEach(r => dval[r.district] = r.cost);
  else for (const [d, fs] of Object.entries(Object.groupBy(feats, f => f.properties.district))) {
    const v = fs.map(priceAt).sort((a, b) => a - b); dval[d] = v[Math.floor(v.length / 2)];
  }
  if (map?.getSource('shops')) { drawDistricts(dval); drawShops(med); }
  $('month').textContent = mlabel(D.months[S.t]);
  $('t-spark').firstElementChild.setAttribute('d', sparkPath(D.median[S.item], 1000, 30));
  index(); ranking(med); legend(med); filterCount();
  if (S.sel) shopPanel();
}

function index() {
  const m = db.D.months[S.t], i = db.D.cci.findIndex(c => c.month.startsWith(m)), c = db.D.cci[i], prev = db.D.cci[i - 1];
  const d = c && prev ? (c.cost / prev.cost - 1) * 100 : null;
  $('k-cci').innerHTML = c ? `${price(c.cost)}<p class="note">${mlabel(m)}, at Penang median prices${d == null ? '' : `. <span class="${dirClass(d)}">${signed(d)}%</span> since ${mlabel(prev.month)}`}</p>`
    : `<p class="note" style="margin:0">${m < db.D.cci[0].month ? 'The basket index starts in January 2024, when fresh milk was first recorded.' : `No basket total for ${mlabel(m)}: at least one ingredient had no recorded price.`}</p>`;
}

function ranking(med) {
  const near = f => !S.me || km(f) <= S.maxKm, diff = (v, ref) => ref == null ? '' : `<small>${vsMedian(pctVs(v, ref))}</small>`;
  const row = (f, p, ref, extra = '') => `<li><button type="button" data-shop="${f.properties.code}">${logo(f.properties)}<span class="who"><b>${f.properties.name}</b><small>${[typeName(f.properties.type), distTxt(f), extra].filter(Boolean).join(', ')}</small></span><span class="tot"><b>${rm(p)}</b>${diff(p, ref)}</span></button></li>`;
  if (!feats.length && S.mode === 'tier') { $('rank-title').textContent = ''; $('rank').innerHTML = '<li class="empty">No shops match these filters. Reset them to see all 169 shops.</li>'; return; }
  const within = S.me ? ` within ${S.maxKm} km of you` : '';
  if (S.rank === 'item') {
    const all = feats.filter(near).map(f => ({ f, p: priceAt(f) })).filter(x => x.p != null).sort((a, b) => a.p - b.p).slice(0, 10);
    $('rank-title').textContent = `${S.item}, ${mlabel(db.D.months[S.t])}${within}. Penang median ${med == null ? 'not available' : rm(med)}.`;
    $('rank').innerHTML = all.slice(0, rankOpen ? 10 : 5).map(x => row(x.f, x.p, med)).join('')
      + (all.length > 5 ? `<li class="more"><button type="button" class="link" id="rank-toggle">${rankOpen ? 'Show fewer' : `Show ${all.length}`}</button></li>` : '')
      || `<li class="empty">No shop here priced this item in ${mlabel(db.D.months[S.t])}. Try another month or reset the filters.</li>`;
  } else {
    const rows = feats.filter(near).map(f => basketAt(f)).filter(x => x.n >= 5).sort((a, b) => b.full - a.full || a.tot / a.ref - b.tot / b.ref).slice(0, 5);
    $('rank-title').textContent = `8 ingredients at one shop${within}, latest prices. Penang median ${rm(medianNow(ALL))}.`;
    $('rank').innerHTML = rows.map(x => row(x.f, x.tot, x.ref, x.full ? 'has all 8' : `has ${x.n} of 8`)).join('')
      + (rows.some(x => !x.full) ? '<li class="note">Shops with fewer items are compared with the median price of the items they have.</li>' : '')
      || '<li class="empty">No shop here has enough of the basket. Reset the filters to see more.</li>';
  }
  $('mode').querySelectorAll('button').forEach(b => { b.classList.toggle('on', b.dataset.m === S.mode); b.setAttribute('aria-pressed', b.dataset.m === S.mode); });
}

function legend(med) {
  $('lg-shops').innerHTML = S.mode === 'tier' ? TIERS.map(t => `<div>${tier(t)}</div>`).join('')
    : `<p>${S.item}, against the median${med == null ? '' : ` (${rm(med)})`}</p><div class="ramp" style="background:linear-gradient(90deg,${COL.less},#b0bab6,${COL.more})"></div><div class="ends"><span>−15%</span><span>median</span><span>+15%</span></div>`;
  $('lg-districts').innerHTML = `<p>${S.mode === 'tier' ? 'Basket cost, last 6 months' : 'Median price this month'}</p>${tintRamp()}<div class="ends"><span>cheaper</span><span>dearer</span></div>`;
}

// ---------- drawing ----------
function drawDistricts(dval) {
  const vs = Object.values(dval), lo = Math.min(...vs);
  const k = vs.length ? ['match', ['get', 'district'], ...Object.entries(dval).flatMap(([d, v]) => [d, DIST_TINT[rampStep(v, vs)]]), 0] : 0;
  map.setPaintProperty('d-fill', 'fill-opacity', byZoom(10, k, 13, ['*', k, .45], 15.5, ['*', k, .12]));
  names = db.B.features.filter(f => dval[f.properties.district] != null).map(f => { const d = f.properties.district, v = dval[d];
    return { type: 'Feature', geometry: { type: 'Point', coordinates: labelSpot(f) }, shape: outlines.features.find(o => o.properties.district === d), properties: { name: d, short: shortDist(d), cost: rm(v), note: v === lo && vs.filter(x => x === lo).length === 1 ? '\nlowest' : '' } }; });
  placeNames();
}
// Rings and dots on screen right now: [x, y, half width, half height]
const markers = () => map.queryRenderedFeatures({ layers: ['shops'] }).map(f => { const q = map.project(f.geometry.coordinates), r = f.properties.point_count ? 24 : 13; return [q.x, q.y, r, r, f.properties.best]; });
// Put each district name where it covers no shop, no ticket and no border at this zoom. A name that is still fine stays where it is
const CAPITAL = [100.33, 5.4165];           // George Town: shops crowd its name out of the street map's own labels when zoomed out
let names = [], placed = '';
const spot = {};
function placeNames() {
  if (!names.length || !map.getLayer('d-name')) return;
  let town = null;
  if (map.getZoom() < 12.3) {
    const size = 13 + Math.max(0, Math.min(1, (map.getZoom() - 8) / 3)) * 4, { width, height } = map.getContainer().getBoundingClientRect();
    const rings = markers();
    if (callout?.box) rings.push(callout.box());
    const host = map.getContainer().getBoundingClientRect();     // buttons and legend that lie over the map
    for (const el of [...document.querySelectorAll('.maplibregl-ctrl-group'), ...(narrow() ? [] : [$('legend')])]) { const r = el.getBoundingClientRect(); if (r.width) rings.push([r.x - host.x + r.width / 2, r.y - host.y + r.height / 2, r.width / 2, r.height / 2]); }
    const shapes = names.map(f => f.shape.geometry.coordinates.map(p => p[0]).reduce((a, b) => b.length > a.length ? b : a).filter((_, i) => i % 4 === 0).map(c => map.project(c)));
    const within = (poly, x, y) => poly.reduce((on, a, i) => { const b = poly.at(i - 1); return (a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x ? !on : on; }, false);
    const sea = (x, y, w) => [-w, 0, w].every(d => map.queryRenderedFeatures([x + d, y], { layers: ['water'] }).length);
    // The capital: the nearest free place around the town itself
    const c = map.project(CAPITAL), over = (x, y) => rings.reduce((n, [bx, by, bw, bh]) => { const ox = 39 + bw - 4 - Math.abs(x - bx), oy = 9 + bh - 4 - Math.abs(y - by); return n + Math.max(0, Math.min(ox, oy)); }, 0);
    let free = [Infinity];
    for (let r = 0; r <= 62; r += 6) for (let a = 0; a < 20; a++) { const x = c.x + Math.cos(a * Math.PI / 10) * r * 1.35, y = c.y + Math.sin(a * Math.PI / 10) * r, n = over(x, y) + r / 12; if (n < free[0]) free = [n, x, y]; }
    if (free[0] < 12) { town = map.unproject(free.slice(1)).toArray(); rings.push([free[1], free[2], 40, 10]); }
    for (const [n, f] of names.entries()) {
      const { district: d } = f.shape.properties, w = Math.max(f.properties.short.length * size * .24, 34), h = size * (f.properties.note ? 1.75 : 1.2), boxes = [...rings, ...names.filter(o => o !== f && spot[o.properties.name]).map(o => { const q = map.project(spot[o.properties.name]); return [q.x, q.y, 50, 20]; })];
      const poly = shapes[n];
      const xs = poly.map(p => p.x), ys = poly.map(p => p.y), lo = [Math.min(...xs) - 40, Math.min(...ys) - 40], hi = [Math.max(...xs) + 40, Math.max(...ys) + 40];
      const inside = (x, y) => within(poly, x, y);
      const cost = (x, y) => boxes.reduce((sum, [bx, by, bw, bh]) => { const ox = w + bw - Math.abs(x - bx), oy = h + bh - Math.abs(y - by); return sum + (ox > 0 && oy > 0 ? 1 + Math.min(ox, oy) / 20 : 0); }, 0)
        + [[-w, 0], [w, 0], [0, -h], [0, h]].filter(([dx, dy]) => !inside(x + dx, y + dy)).length * .6 + (x - w < 4 || x + w > width - 4 || y - h < 4 || y + h > height - 34 ? 6 : 0);
      const old = spot[d] && map.project(spot[d]);
      if (old && cost(old.x, old.y) < .7) continue;
      const mid = map.project(labelSpot(db.B.features.find(o => o.properties.district === d)));
      const beside = (x, y) => poly.some(v => Math.abs(v.x - x) < w + 16 && Math.abs(v.y - y) < h + 10);
      let best = [Infinity, mid];
      for (let i = 1; i < 24; i++) for (let j = 1; j < 24; j++) {
        const x = lo[0] + (hi[0] - lo[0]) * i / 24, y = lo[1] + (hi[1] - lo[1]) * j / 24, home = inside(x, y);
        const c = (home ? cost(x, y) : cost(x, y) - 1.6) + Math.hypot(x - mid.x, y - mid.y) / (home ? 2000 : 250);     // open sea beside the district is second best
        if (c < best[0] && (home || (beside(x, y) && !shapes.some(s => within(s, x, y)) && sea(x, y, w)))) best = [c, { x, y }];
      }
      spot[d] = map.unproject([best[1].x, best[1].y]).toArray();
    }
  }
  const data = { type: 'FeatureCollection', features: [...names.map(({ type, properties, geometry }) => ({ type, properties, geometry: { type: 'Point', coordinates: spot[properties.name] ?? geometry.coordinates } })),
    ...(town ? [{ type: 'Feature', properties: { town: 'George Town' }, geometry: { type: 'Point', coordinates: town } }] : [])] };
  const key = JSON.stringify(data);              // writing the same labels again would never let the map rest
  if (key !== placed) { placed = key; map.getSource('d-names').setData(data); }
}
const fillOf = (f, med) => S.mode === 'tier' ? TIER_COL[f.properties.tier] : ratioColour(priceAt(f) / med);
function drawShops(med = db.D.median[S.item][S.t]) {
  if (!map?.getSource('shops')) return;
  const ranked = feats.map(f => ({ f, p: priceAt(f) })).filter(x => x.p != null).sort((a, b) => a.p - b.p);
  const sel = S.sel && shop(S.sel), best = (S.me ? ranked.find(x => km(x.f) <= S.maxKm) : null) ?? ranked[0];
  const pick = sel ? ranked.find(x => x.f === sel) ?? { f: sel, p: null } : best;
  const only = new Set([sel, S.cmp && shop(S.cmp)].filter(Boolean));
  const art = f => { const open = S.mode === 'tier' && f.properties.tier === 'Not ranked'; return `dot|${fillOf(f, med)}|${open ? '#7b8984' : '#fff'}|${f.properties.radius ? 0 : 1}`; };
  map.getSource('shops').setData({ type: 'FeatureCollection', features: feats.filter(f => !only.has(f)).map(f => {
    const p = priceAt(f), item = S.mode === 'item', cost = item ? rm(p) : '', name = f.properties.label;
    return { type: 'Feature', geometry: f.geometry, properties: { code: f.properties.code, ...(f.properties.brand && { logo: `logo|${f.properties.brand}` }), art: art(f), band: band(f, p, med), best: f === pick?.f ? 1 : 0, p: item ? p : 1e6, near: cost, 'mid-label': cost || name, full: cost ? `${name}\n${cost}` : name } };
  }) });
  map.getSource('focus').setData({ type: 'FeatureCollection', features: [...only].map(f => {
    const main = f === sel, approx = f.properties.radius > 0, c = feats.includes(f) ? fillOf(f, med) : '#fff';
    return { type: 'Feature', geometry: f.geometry, properties: { code: f.properties.code, art: main && !approx ? `pin|${c}` : `sel|${c}`, anchor: main && !approx ? 'bottom' : 'center'} };
  }) });
  map.getSource('area').setData(sel && sel.properties.radius ? { type: 'Feature', geometry: circle(sel.geometry.coordinates, sel.properties.radius), properties: {} } : EMPTY);
  drawCallout(pick, pick && pick === best ? S.me ? 'Cheapest near you' : `Cheapest ${S.item}` : S.item, pick === ranked[0], !!sel);
}
// One price ticket at a time: on the selected shop, else on the cheapest one
function drawCallout(pick, tag, cheapest, pinned) {
  callout?.remove(); callout = null;
  if (!pick || !$('ly-s').checked || (pick.p == null && !pinned) || (pinned && narrow() && isOpen('shop'))) return;
  const { code, name, radius } = pick.f.properties, exactPin = pinned && !radius;
  const el = Object.assign(document.createElement('button'), { type: 'button', innerHTML: (pick.f.properties.brand ? logo(pick.f.properties) : '') + (pick.p == null ? `<small>${name}</small><small class="long">No ${S.item} price this month</small>` : `<small>${tag}</small>${price(pick.p)}<small>${name}</small>`) });
  el.dataset.shop = code; el.insertAdjacentHTML('beforeend', '<i class="lead"></i>');
  let at = pick.f.geometry.coordinates;
  const look = cheapest ? 'callout' : 'callout plain';
  callout = new maplibregl.Marker({ element: el, anchor: 'center' }).setLngLat(at).addTo(map);
  // Stand on whichever side covers the fewest shops and stays clear of the edges and the legend
  callout.settle = () => {
    // A shop inside a ring has no dot of its own, so point at the ring
    const hold = pinned ? null : markers().find(m => m[4]);
    at = hold ? map.unproject(hold.slice(0, 2)).toArray() : pick.f.geometry.coordinates; callout.setLngLat(at);
    const w = el.offsetWidth / 2, h = el.offsetHeight / 2, p = map.project(at), gap = pinned ? 22 : hold?.[2] > 20 ? 27 : 16, box = pad(), { width, height } = map.getContainer().getBoundingClientRect();
    const y0 = exactPin ? -30 : 0, sides = [['up', 0, -h - (exactPin ? 52 : gap)], ['right', w + gap, y0], ['left', -w - gap, y0], ['down', 0, h + gap]]
      .flatMap(([side, x, y]) => [0, .7, -.7].map(k => side === 'up' || side === 'down' ? [side, x + k * w, y, k] : [side, x, y + k * h, k]));
    const others = markers().filter(m => !hold || Math.hypot(m[0] - hold[0], m[1] - hold[1]) > 3);
    const cost = ([, x, y, k]) => { const cx = p.x + x, cy = p.y + y, out = cx - w < 8 || cx + w > width - 8 || cy - h < (narrow() ? box.top - 40 : 8) || cy + h > height - 8, legend = !narrow() && cx - w < 220 && cy + h > height - 320;
      return others.reduce((n, [qx, qy, r]) => { const ox = w + r - Math.abs(qx - cx), oy = h + r - Math.abs(qy - cy); return n + (ox > 0 && oy > 0 ? 1 + Math.min(ox, oy) / 20 : 0); }, 0) + (out || legend ? 100 : 0) + Math.abs(k) / 2; };
    let best = sides.reduce((a, b) => cost(b) < cost(a) ? b : a);
    // Crowded: stand in open space a little further off, joined by a line
    if (cost(best) >= 1) for (let r = 90; r <= 230; r += 28) for (let a = 0; a < 24; a++) {
      const far = ['far', Math.cos(a * Math.PI / 12) * (r + w * .6), Math.sin(a * Math.PI / 12) * r, r / 500];
      if (cost(far) < cost(best)) best = far;
    }
    const [side, x, y, k] = best, reach = Math.min(w / Math.abs(x), h / Math.abs(y)), len = Math.hypot(x, y);
    Object.assign(el.querySelector('.lead').style, side === 'far' ? { width: `${len * (1 - reach) - gap + 6}px`, transform: `translate(${w - x * reach}px,${h - y * reach}px) rotate(${Math.atan2(-y, -x)}rad)` } : { width: 0 });
    el.className = el.className.replace(/\b(callout|plain|to-\w+)\b/g, '').trim() + ` ${look} to-${side}`;
    if (side !== 'far') el.style.setProperty('--arrow', `${50 - k * 50}%`);
    callout.setOffset([x, y]);
    callout.box = () => { const q = map.project(at); return [q.x + x, q.y + y, w, h]; };
  };
  callout.getElement().classList.add('callout'); callout.settle();
}

// ---------- shop details and comparison ----------
export function showShop(code) {
  const comparing = S.cmp && S.cmp !== code;
  S.sel = code;
  panel('shop', !(comparing && narrow()));    // on phones the comparison takes the sheet's place
  shopPanel();
  $('shop').scrollTop = 0;
  chooser?.remove(); drawShops();
  if (comparing) compareCard(S.cmp, code);
}
function closeShop() {
  S.sel = null;
  panel('shop', false);
  drawShops();
}
function shopPanel() {
  const { D } = db, p = shop(S.sel).properties, month = mlabel(D.months[S.t]);
  const last = it => { const s = p.prices[it]; if (s) for (let i = S.t; i >= 0; i--) if (s[i] != null) return s[i]; return null; };
  const cur = last(S.item), med = D.median[S.item][S.t];
  const have = D.items.filter(it => it !== 'Milo 900g').map(last).filter(v => v != null);
  const picked = S.cmp === p.code;
  const gapNow = cur != null && med != null ? pctVs(cur, med) : null;
  $('shop').innerHTML = `
    <button type="button" class="link back" data-close="shop">${icon('back')}All shops</button>
    <div class="pane-hd">${logo(p, 'big')}<h2>${p.name}</h2><button type="button" class="icon-btn only-sheet" data-close="shop" aria-label="Close shop details">${icon('close')}</button></div>
    <p>${typeName(p.type)}, ${p.district}</p>
    <p class="addr">${p.address}</p>
    ${p.radius ? `<p class="approx"><b>Approximate location.</b> This address is not mapped yet. The shop is ${inOn(p.place)} ${p.place}, somewhere inside the circle.</p>` : ''}
    <p>${tier(p.tier)}${p.index ? `, ${vsMedian((p.index - 1) * 100)} against the median overall` : ': too few ingredients to compare'}</p>
    <div class="pair"><div><h3>${S.item}</h3>${cur == null ? '<p class="note">Not sold or not recorded</p>' : price(cur)}${gapNow == null ? '' : `<small>${vsMedian(gapNow)} vs median</small>`}</div>
      <div><h3>Basket</h3>${have.length ? price(have.reduce((a, b) => a + b, 0)) : '<p class="note">No prices recorded</p>'}<small>${have.length} of 8 items, last known</small></div></div>
    <button type="button" class="btn wide ${picked ? 'on' : ''}" id="cmp-btn" ${S.cmp && !picked ? 'hidden' : ''}>${picked ? 'Now select another shop' : 'Compare with another shop'}</button>
    <h3>${S.item} over time</h3>
    <p class="keys"><span class="k1">This shop</span><span class="k2">Penang median</span></p><div id="shop-chart"></div>
    <h3>Last known prices, up to ${month}</h3>
    <table class="list"><thead><tr><th>Item</th><th class="n">Shop</th><th class="n">Median</th><th class="n">Gap</th></tr></thead><tbody>${D.items.map(it => { const l = last(it), m = D.median[it][S.t];
      return `<tr><td>${it}</td><td class="n">${l == null ? '–' : l.toFixed(2)}</td><td class="n note">${m == null ? '–' : m.toFixed(2)}</td><td class="n ${l != null && m != null ? dirClass(l - m) : ''}">${l != null && m != null ? signed(l - m, 2) : '–'}</td></tr>`; }).join('')}</tbody></table>
    <p class="note">Prices in RM.</p>`;
  lineChart($('shop-chart'), [{ name: 'This shop', values: p.prices[S.item] || D.months.map(() => null), cls: 's1' }, { name: 'Median', values: D.median[S.item], cls: 's2' }], { h: 160, mark: S.t, end: false });
  $('cmp-btn').onclick = () => {
    S.cmp = picked ? null : p.code; shopPanel();
    if (S.cmp && narrow()) closeShop();    // the sheet would cover the other shops
    compareHint();
  };
}
function compareHint() {
  const el = $('cmpcard'); el.hidden = !S.cmp;
  if (S.cmp) el.innerHTML = `<div class="pane-hd"><p>Comparing <b>${shop(S.cmp).properties.name}</b>. Select another shop.</p><button type="button" class="icon-btn" data-close="cmp" aria-label="Cancel comparison">${icon('close')}</button></div>`;
}
function compareCard(a, b) {
  // Totals only cover ingredients that both shops priced recently, so the two sums can be compared
  const recent = (c, it) => lastPrice(shop(c), it, 3)?.p ?? null, same = basketItems().filter(it => recent(a, it) != null && recent(b, it) != null);
  const [A, Z] = [a, b].map(c => ({ p: shop(c).properties, item: recent(c, S.item), tot: same.reduce((sum, it) => sum + recent(c, it), 0) }));
  const win = (x, y) => x != null && y != null && x < y ? 'win' : '';
  const gap = A.item != null && Z.item != null ? Math.abs(A.item - Z.item) : null;
  const row = (name, f) => `<tr><td>${name}</td><td class="n ${f(A, Z)[1]}">${f(A, Z)[0]}</td><td class="n ${f(Z, A)[1]}">${f(Z, A)[0]}</td></tr>`;
  const el = $('cmpcard'); el.hidden = false;
  el.innerHTML = `<div class="pane-hd"><h2>Compare</h2><button type="button" class="icon-btn" data-close="cmp" aria-label="Close comparison">${icon('close')}</button></div>
    <table class="list"><thead><tr><th></th>${[A, Z].map(x => `<th class="n"><button type="button" class="link" data-shop="${x.p.code}">${x.p.name}</button></th>`).join('')}</tr></thead><tbody>
      ${row(S.item, (x, y) => [x.item == null ? 'no recent price' : rm(x.item), win(x.item, y.item)])}
      ${same.length ? row(same.length === 8 ? 'Basket of 8' : `${plural(same.length, 'item')} both sell`, (x, y) => [rm(x.tot), win(x.tot, y.tot)]) : ''}
      ${row('Tier', x => [tier(x.p.tier), ''])}</tbody></table>
    ${gap == null ? '' : gap < .005 ? `<p>Both charge the same for ${S.item}.</p>` : `<p><b>${(A.item < Z.item ? A : Z).p.name}</b> is <span class="down">${rm(gap)}</span> cheaper for ${S.item}.</p>`}
    <p class="note">${same.length ? 'Prices recorded in the last 3 months.' : 'These shops have no recently priced items in common.'}</p>`;
}
function closeCompare() { S.cmp = null; $('cmpcard').hidden = true; if (S.sel) shopPanel(); }

// ---------- filters ----------
const GROUPS = { tier: () => TIERS, type: () => uniq('type'), district: () => uniq('district') };
const uniq = k => [...new Set(db.G.features.map(f => f.properties[k]))].sort();
function syncFilters() { for (const k in GROUPS) $(`f-${k}`).querySelectorAll('input').forEach(i => i.checked = S.f[k].has(i.value)); }
function resetFilters() { for (const k in GROUPS) S.f[k] = new Set(GROUPS[k]()); syncFilters(); }
function filterCount() {
  const n = Object.keys(GROUPS).filter(k => S.f[k].size < GROUPS[k]().length).length;
  $('f-cnt').hidden = !n; $('f-cnt').textContent = n;
  $('f-done').textContent = `Show ${plural(db.G.features.filter(visible).length, 'shop')}`;
}

// ---------- entry points for the other pages ----------
export async function goShop(code) {
  const f = shop(code);
  if (!visible(f)) { resetFilters(); render(); }   // a filter would hide the shop we are going to
  showShop(code);
  await ensureMap().catch(() => null);
  map?.resize();                                   // the page may have been hidden until now
  map?.flyTo({ center: f.geometry.coordinates, zoom: closeUp(f), padding: pad(), speed: 1.6, maxDuration: 2600 });
}
export async function goDistrict(d) {
  S.f.district = new Set([d]); syncFilters(); render();
  await ensureMap().catch(() => null);
  map?.resize();
  map?.fitBounds(penang(d), { padding: pad() });
}

export function initMap() {
  const { D, G } = db;
  for (const k in GROUPS) {
    const n = Object.groupBy(G.features, f => f.properties[k]);
    $(`f-${k}`).innerHTML = GROUPS[k]().map(v => `<label class="chk"><input type="checkbox" value="${v}">${k === 'tier' ? tier(v) : typeName(v)}<span class="n">${n[v]?.length ?? 0}</span></label>`).join('');
    $(`f-${k}`).onchange = e => { S.f[k][e.target.checked ? 'add' : 'delete'](e.target.value); render(); };
  }
  resetFilters();
  $('f-reset').onclick = async () => { resetFilters(); render(); map?.fitBounds(penang(), { padding: pad() }); };

  $('v-map').addEventListener('click', e => {
    const open = e.target.closest('[data-panel]'), close = e.target.closest('[data-close]');
    if (open) panel(open.dataset.panel, !isOpen(open.dataset.panel));
    if (close) ({ shop: closeShop, cmp: closeCompare }[close.dataset.close] ?? (() => panel(close.dataset.close, false)))();
    if (e.target.id === 'rank-toggle') { rankOpen = !rankOpen; render(); }
  });
  $('mode').onclick = e => { const m = e.target.dataset.m; if (!m) return; S.mode = m; document.dispatchEvent(new CustomEvent('capen:item', { detail: m === 'item' && S.pick === ALL ? S.item : null })); render(); };
  $('rtabs').onclick = e => { const k = e.target.dataset.t; if (!k) return;
    $('rtabs').querySelectorAll('button').forEach(b => { b.classList.toggle('on', b.dataset.t === k); b.setAttribute('aria-pressed', b.dataset.t === k); });
    for (const x of ['cheap', 'basket']) $(`tp-${x}`).hidden = x !== k; };
  dotPlot($('by-type'), sorted(D.cci_type), 'premise_type');
  dotPlot($('by-district'), sorted(D.cci_district), 'district', { attr: 'data-district' });

  for (const [id, layers] of Object.entries(LAYERS))
    $(id).onchange = e => { if (map?.getSource('shops')) { layers.filter(l => map.getLayer(l)).forEach(l => map.setLayoutProperty(l, 'visibility', e.target.checked ? 'visible' : 'none')); render(); } };

  // A place outside the chosen district would look empty, so show every district again
  const everyDistrict = d => { if (S.f.district.size && !S.f.district.has(d) || !d) { S.f.district = new Set(uniq('district')); syncFilters(); render(); } };
  $('near').onclick = async () => {
    const b = $('near'); b.disabled = true;
    try { await locate(); notice(); everyDistrict(); $('rtabs').querySelector('[data-t=cheap]').click(); document.dispatchEvent(new Event('capen:location')); panel('insights', true); map?.flyTo({ center: [S.me.lon, S.me.lat], zoom: 12.5, padding: pad() }); }
    catch (msg) { notice(msg, 5000); }
    b.disabled = false;
  };
  document.addEventListener('capen:location', () => { placeMe(); render(); });

  // Search: districts, then places from OpenStreetMap, then shops by name, type or address
  const q = $('q'), res = $('results');
  const norm = t => t.toLowerCase().replace(/lotus'?s?/g, 'lotus').replace(/[’',./()-]/g, ' ').replace(/\bgeorgetown\b/g, 'george town').replace(/\b(sg|tmn|jln|bkt|kg|lrg|ayer|teluk)\b/g, w => ({ sg: 'sungai', tmn: 'taman', jln: 'jalan', bkt: 'bukit', kg: 'kampung', lrg: 'lorong', ayer: 'air', teluk: 'telok' })[w]).replace(/\s+/g, ' ').trim();
  let places = null;
  const loadPlaces = () => places ??= fetch('data/places.json').then(r => r.ok ? r.json() : []).catch(() => []);
  q.onfocus = loadPlaces;
  q.oninput = async () => {
    const text = norm(q.value), words = text.split(' ');
    if (text.length < 2) { res.innerHTML = ''; return; }
    const all = await loadPlaces();
    if (norm(q.value) !== text) return;              // typed on while the places loaded
    const has = h => words.every(w => h.includes(w)), head = (t, rows) => rows.length ? `<h3>${t}</h3>${rows.join('')}` : '';
    const dists = db.B.features.map(f => f.properties.district).filter(d => has(norm(d)));
    const first = n => norm(n).startsWith(text) ? 0 : 1, near = c => G.features.filter(f => metres(f.geometry.coordinates, c) < 2000).length;
    const spots = all.map((p, i) => ({ p, i })).filter(x => has(norm(x.p[0]))).sort((a, b) => first(a.p[0]) - first(b.p[0])).slice(0, 4);
    const shops = G.features.filter(({ properties: p }) => has(norm(`${p.name} ${p.raw} ${p.district} ${p.type} ${p.address}`))).slice(0, 8);
    res.innerHTML = head('Districts', dists.map(d => `<button type="button" data-district="${d}"><b>${d}</b><small>District, ${G.features.filter(f => f.properties.district === d).length} shops</small></button>`))
      + head('Places', spots.map(({ p, i }) => `<button type="button" data-place="${i}"><b>${p[0]}</b><small>${p[1][0].toUpperCase() + p[1].slice(1)}, ${p[4]}, ${near([p[2], p[3]]) ? plural(near([p[2], p[3]]), 'shop') : 'no shops'} within 2 km</small></button>`))
      + head('Shops', shops.map(({ properties: p }) => `<button type="button" data-shop="${p.code}">${logo(p)}<span class="who"><b>${p.name}</b><small>${p.address}</small></span></button>`))
      || '<p class="empty">Nothing found. Try a shorter name, a street or a district.</p>';
  };
  q.onkeydown = e => {
    if (e.key === 'Enter') res.querySelector('button')?.click();
    if (e.key === 'Escape') { q.value = ''; res.innerHTML = ''; }
    if (e.key === 'ArrowDown') { e.preventDefault(); res.querySelector('button')?.focus(); }
  };
  res.onkeydown = e => {
    const all = [...res.querySelectorAll('button')], i = all.indexOf(document.activeElement), to = { ArrowDown: all[i + 1], ArrowUp: all[i - 1] ?? q }[e.key];
    if (to) { e.preventDefault(); to.focus(); }
    if (e.key === 'Escape') { e.stopPropagation(); q.value = ''; res.innerHTML = ''; q.focus(); }
  };
  res.onclick = async e => {
    const b = e.target.closest('button'); if (!b) return;
    q.value = ''; setTimeout(() => res.innerHTML = '');
    if (!b.dataset.place) return;
    const [, kind, lon, lat, district] = (await places)[b.dataset.place];
    everyDistrict(district);
    closeShop(); panel('insights', false);
    await ensureMap().catch(() => null);
    map?.flyTo({ center: [lon, lat], zoom: { city: 13.2, town: 14, suburb: 14.2, quarter: 14.5 }[kind] ?? 15, padding: pad(), speed: 1.6, maxDuration: 2600 });
  };

  // Time slider: ticks sit at the real position of each January
  const sl = $('slider'), n = D.months.length - 1;
  sl.max = n; sl.value = S.t;
  $('years').innerHTML = D.months.map((m, i) => m.endsWith('-01') ? `<span style="--x:${i / n}">${m.slice(0, 4)}</span>` : '').join('');
  const setMonth = t => { S.t = t; sl.value = t; sl.setAttribute('aria-valuetext', mlabel(D.months[t])); render(); };
  let timer = null;
  const stop = () => { clearInterval(timer); timer = null; $('play').innerHTML = icon('play'); $('play').setAttribute('aria-label', 'Play months'); };
  sl.oninput = () => { stop(); setMonth(+sl.value); };
  $('play').onclick = () => {
    if (timer) return stop();
    $('play').innerHTML = icon('pause'); $('play').setAttribute('aria-label', 'Pause');
    if (S.t === n) setMonth(0);
    timer = setInterval(() => S.t >= n ? stop() : setMonth(S.t + 1), 500);
  };
  addEventListener('hashchange', () => timer && stop());
  addEventListener('keydown', e => { if (e.key === 'Escape' && location.hash === '#map' && !$('help').open) { if (S.sel) closeShop(); else panel('filters', false); } });
}
