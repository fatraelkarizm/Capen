// Shared state, data access and small formatting helpers used by every page.

export const ALL = '__all__';                       // picker value for the whole basket
export const BASKET_LABEL = 'Basket of 8 ingredients';
export const TIERS = ['Budget', 'Mid-range', 'Premium', 'Not ranked'];
// Teal is cheaper and vermilion is dearer everywhere; grey sits at the median. The pair stays apart for colour-blind readers.
export const COL = { less: '#00856a', mid: '#7b8984', more: '#d1462a' };
export const TIER_COL = { Budget: COL.less, 'Mid-range': COL.mid, Premium: COL.more, 'Not ranked': '#fff' };
// Districts have a hue of their own, slate violet, because teal and vermilion already mean cheaper and dearer.
// Darker means dearer. On the map the same five steps are see-through tints of one ink, so streets and parks stay visible.
export const DIST_INK = '#4a4488', DIST_TINT = [.04, .09, .14, .2, .27];
export const tintRamp = () => `<div class="ramp">${DIST_TINT.map(k => `<i style="background:color-mix(in srgb, ${DIST_INK} ${k * 100}%, #f5f5f1)"></i>`).join('')}</div>`;
export const DIST_RAMP = ['#e9e8f2', '#d8d6e8', '#c5c2dd', '#b2aed1', '#9f9ac5'];
export const rampStep = (v, all) => { const lo = Math.min(...all), hi = Math.max(...all); return hi > lo ? Math.min(4, Math.floor((v - lo) / (hi - lo) * 5)) : 2; };

// D: summary.json, G: shops.geojson, B: districts.geojson
export const db = { D: null, G: null, B: null };

export const S = {
  mode: 'tier',          // dots coloured by 'tier' or by 'item' price
  rank: 'item',          // map list ranks one 'item' or the whole 'basket'
  pick: null,            // value of the ingredient pickers: an item or ALL
  item: null,            // last single item picked (the map always needs one)
  t: 0,                  // month index shown on the map
  sel: null,             // selected shop code
  cmp: null,             // shop code picked for comparison
  f: { tier: new Set(), type: new Set(), district: new Set() },
  me: null,              // { lat, lon } once the visitor shares a location
  maxKm: 10,
};

export async function loadData() {
  const get = async u => {
    const r = await fetch(u);
    if (!r.ok) throw new Error(`${u}: ${r.status}`);
    return r.json();
  };
  [db.D, db.G, db.B] = await Promise.all(['data/summary.json', 'data/shops.geojson', 'data/districts.geojson'].map(get));
  // PriceCatcher still lists some Lotus's hypermarkets by their old Tesco name
  for (const { properties: p } of db.G.features) {
    p.raw = p.name;
    p.label = tidy(p.name.replace(/^TESCO( EXTRA)?/, "LOTUS'S"));     // short form for the map
    p.name = p.label + (/^TESCO\b/.test(p.raw) ? ' (ex-Tesco)' : '');
    p.brand = Object.keys(BRANDS).find(k => BRANDS[k].test(p.raw));
  }
}

// Chains with a logo in img/logos. Each logo belongs to its owner and only marks which chain a shop is
export const BRANDS = { speedmart: /99 ?SPEEDMART/, lotus: /^TESCO|LOTUS/, econsave: /ECONSAVE/, mydin: /MYDIN/, aeonbig: /AEON BIG/, aeon: /AEON|JUSCO/, giant: /\bGIANT\b/, sunshine: /^SUNSHINE/, tf: /^TF\b|\bTF VALUE/,
  billion: /BILLION SHOPPING/, jms: /^JMS\b/, mercato: /^MERCATO\b/ };
// Marks drawn in white or yellow need their own ground
export const PLATE = { mydin: '#c4161c', jms: '#651008' };
export const logoSrc = b => `img/logos/${b}.png`;
export const logo = (p, size = '') => `<span class="shopmark ${size}${p.brand ? ` chain-${p.brand}` : ''}" aria-hidden="true">${p.brand ? `<img src="${logoSrc(p.brand)}" alt="" loading="lazy">` : icon(p.type === 'Pasar Basah' ? 'stall' : 'store')}</span>`;

// PriceCatcher writes names in capitals. Initials such as JMS or AEON keep theirs
const CAPS = /^(99|AEON|JMS|LS|MF|SK|YS|TF|HR|KN|MS|MDJ|TGT|ZAF|AA|BM|TDD|PG|MPPP|A&B|BL|II|III)$/;
const tidy = n => n.replace(/^'/, '').replace(/\s+/g, ' ').replace(/SDN\.BHD/, 'SDN. BHD').replace(/[^\s()]+/g, w => CAPS.test(w) ? w : w.toLowerCase().replace(/^[a-z]|-[a-z]/g, c => c.toUpperCase())).replace(/ And /g, ' and ');

// ---------- formatting ----------
export const $ = id => document.getElementById(id);
export const icon = n => `<svg class="i" aria-hidden="true"><use href="#i-${n}"/></svg>`;
export const rm = v => 'RM\u00a0' + v.toFixed(2);   // no line break between RM and the figure
export const mlabel = m => new Date(m.slice(0, 7) + '-01').toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });
export const signed = (v, d = 1) => { const a = Math.abs(v).toFixed(d); return (+a ? v > 0 ? '+' : '−' : '') + a; };
export const dirClass = v => v < 0 ? 'down' : v > 0 ? 'up' : '';
export const typeName = t => t.replace('Pasar Raya / ', '');
export const tier = t => `<span class="tier${t === 'Not ranked' ? ' hollow' : ''}" style="--c:${TIER_COL[t]}">${t}</span>`;
export const pctVs = (p, ref) => (p / ref - 1) * 100;
export const vsMedian = d => `<span class="${dirClass(Math.abs(d) < .05 ? 0 : d)}">${signed(d)}%</span>`;
export const belowMedian = d => Math.abs(d) < .05 ? 'the same as' : `<span class="${dirClass(d)}">${Math.abs(d).toFixed(1)}% ${d < 0 ? 'below' : 'above'}</span>`;
export const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
export const unitWord = it => it === ALL ? 'basket' : /eggs/i.test(it) ? 'tray' : 'pack';
// A price set like a supermarket shelf label: small RM, large ringgit, raised sen
export const price = v => {
  const [r, s] = v.toFixed(2).split('.');
  return `<span class="price"><span class="sr">${rm(v)}</span><span aria-hidden="true"><i>RM</i>${(+r).toLocaleString('en-MY')}<sup>${s}</sup></span></span>`;
};

// ---------- prices ----------
export const shop = code => db.G.features.find(f => f.properties.code === code);
export const basketItems = () => db.D.items.filter(it => it !== 'Milo 900g');   // same 8 items as the Café Cost Index
export const itemLabel = it => it === ALL ? BASKET_LABEL : it;

// Last price of an item at a shop, looking back a number of months from the newest one
export function lastPrice(f, it, back) {
  const s = f.properties.prices[it];
  if (!s) return null;
  for (let i = s.length - 1; i >= Math.max(0, s.length - back); i--) if (s[i] != null) return { p: s[i], i };
  return null;
}
export function medianNow(it) {
  if (it === ALL) return db.D.cci.at(-1).cost;
  return db.D.median[it].findLast(v => v != null) ?? null;
}
// Basket at one shop: total, number of items found, and what a median shop charges for those same items
export function basketAt(f, back = 3) {
  const items = basketItems();
  let tot = 0, n = 0, ref = 0, i = Infinity;
  for (const it of items) {
    const lp = lastPrice(f, it, back);
    if (lp) { tot += lp.p; n++; ref += medianNow(it); i = Math.min(i, lp.i); }
  }
  const full = n === items.length;
  return { f, tot, n, of: items.length, full, ref: full ? medianNow(ALL) : ref, i };
}
// Shops from cheapest to dearest for an item, or for the full basket
export function cheapest(it, back = 3) {
  const rows = it === ALL
    ? db.G.features.map(f => basketAt(f, back)).filter(b => b.full).map(b => ({ f: b.f, lp: { p: b.tot, i: b.i } }))
    : db.G.features.map(f => ({ f, lp: lastPrice(f, it, back) })).filter(x => x.lp);
  return rows.sort((a, b) => a.lp.p - b.lp.p);
}
export const seen = i => i < db.D.months.length - 1 ? `seen ${mlabel(db.D.months[i])}` : '';
export const sorted = rows => [...rows].sort((a, b) => a.cost - b.cost);

// Where a district's label fits best: the spot inside its outline that is furthest from any shop and from the edge.
// Borders count almost double, so labels of neighbouring districts stay apart. Sideways distance counts for less, because labels are wider than they are tall.
const spots = {};
export function labelSpot(f) {
  return spots[f.properties.district] ??= (() => {
    const rings = (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates).map(p => p[0]), ring = rings.sort((a, b) => b.length - a.length)[0];
    const inside = (x, y) => ring.reduce((on, [x1, y1], i) => { const [x2, y2] = ring[(i || ring.length) - 1]; return (y1 > y) !== (y2 > y) && x < (x2 - x1) * (y - y1) / (y2 - y1) + x1 ? !on : on; }, false);
    // Edge points every few hundred metres, so long straight borders count too
    const edge = ring.flatMap(([x1, y1], i) => { const [x2, y2] = ring[(i + 1) % ring.length], n = Math.ceil(Math.hypot(x2 - x1, y2 - y1) / .005); return Array.from({ length: n }, (_, k) => [x1 + (x2 - x1) * k / n, y1 + (y2 - y1) * k / n]); });
    const shops = db.G.features.map(g => g.geometry.coordinates), gap = (x, y) => ([a, b]) => Math.hypot((a - x) / 2.2, b - y), xs = ring.map(p => p[0]), ys = ring.map(p => p[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], N = 36;
    let best = [-1, 0, 0];
    for (let i = 1; i < N; i++) for (let j = 1; j < N; j++) {
      const x = x0 + (x1 - x0) * i / N, y = y0 + (y1 - y0) * j / N;
      if (!inside(x, y)) continue;
      const d = Math.min(...shops.map(gap(x, y)), ...edge.map(p => gap(x, y)(p) * .55));
      if (d > best[0]) best = [d, x, y];
    }
    return best.slice(1);
  })();
}

// ---------- location ----------
export function km(f) {
  if (!S.me) return null;
  const [lo, la] = f.geometry.coordinates, r = x => x * Math.PI / 180;
  const a = Math.sin(r(la - S.me.lat) / 2) ** 2 + Math.cos(r(S.me.lat)) * Math.cos(r(la)) * Math.sin(r(lo - S.me.lon) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(a));
}
// A shop that is only known by street or area gets an "about"
export const distTxt = f => S.me ? (f.properties.radius > 150 ? 'about ' : '') + kmTxt(km(f)) : '';
export const kmTxt = d => d == null ? '' : d < 1 ? `${Math.round(d * 1000)} m` : `${d.toFixed(1)} km`;
// Resolves when a position is known; rejects with a message that can be shown as is
export function locate() {
  return new Promise((ok, fail) => {
    if (!navigator.geolocation) return fail('This browser cannot share its location. Filter by district instead.');
    navigator.geolocation.getCurrentPosition(
      p => { S.me = { lat: p.coords.latitude, lon: p.coords.longitude }; ok(S.me); },
      () => fail('Location was not shared. Filter by district instead.'),
      { enableHighAccuracy: true, timeout: 10000 });
  });
}
