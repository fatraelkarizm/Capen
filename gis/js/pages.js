// Overview, trends, ranking and method pages.
import { $, ALL, COL, S, TIERS, TIER_COL, belowMedian, cheapest, db, dirClass, itemLabel, medianNow, mlabel, pctVs, plural, price, rm, seen, signed, sorted, tier, typeName, unitWord, vsMedian, logo } from './core.js';
import { dotPlot, forest, gapBar, lineChart, penang, pile, rail } from './charts.js';

const low = s => s.toLowerCase();
const esc = s => s.replace(/[<&]/g, '');
const shopLink = p => `<button type="button" class="link" data-shop="${p.code}">${p.name}</button>`;
const ranked = () => db.G.features.filter(f => f.properties.index).sort((a, b) => a.properties.index - b.properties.index);
const pct = (v, d = 1) => `${Math.abs(v).toFixed(d)}%`;

// ---------- overview: parts that do not depend on the chosen ingredient ----------
export function overview() {
  const { D, G } = db, types = sorted(D.cci_type), dists = sorted(D.cci_district), lo = types[0], hi = types.at(-1);
  const gapT = hi.cost - lo.cost, gapD = dists.at(-1).cost - dists[0].cost;
  $('h-title').textContent = `The same café basket costs ${rm(gapT)} more at a ${low(hi.premise_type)}`;
  $('h-sub').textContent = `Capen compares the price of nine café ingredients at ${G.features.length} Penang shops, so you know where to buy and when.`;
  rail($('h-rail'), types.map((r, i) => ({ v: r.cost, cls: i ? '' : 'best', html: `<b>${typeName(r.premise_type)}</b>${price(r.cost)}<small>${i ? `${rm(r.cost - lo.cost)} more` : 'cheapest on average'}</small>` })),
    { min: 70, max: Math.ceil(hi.cost / 5) * 5, step: 5, span: { from: lo.cost, to: hi.cost, text: `${rm(gapT)} apart` }, enter: true });

  $('h-dist-t').textContent = 'The kind of shop matters more than the district';
  $('h-dist-p').innerHTML = `Between the cheapest and dearest district the basket differs by <b>${rm(gapD)}</b>. Between shop types it differs by <b>${rm(gapT)}</b>, ${(gapT / gapD).toFixed(1)} times as much.`;
  penang($('h-penang'), dists);
  dotPlot($('h-dist'), dists, 'district', { attr: 'data-district', band: { name: 'Range by shop type', lo: lo.cost, hi: hi.cost, text: rm(gapT) } });
  // Pointing at a row lights up the district on the map, and the other way round
  const light = (d, on) => { const map = $('h-penang'); map.querySelectorAll('path').forEach((p, i) => { const hit = on && p.dataset.district === d; p.classList.toggle('on', hit); map.querySelectorAll('.name')[i].classList.toggle('on', hit); }); };
  for (const host of [$('h-dist'), $('h-penang')]) for (const [ev, on] of [['pointerover', true], ['pointerout', false], ['focusin', true], ['focusout', false]])
    host.addEventListener(ev, e => { const t = e.target.closest('[data-district]'); if (t) light(t.dataset.district, on); });

  const list = ranked();
  pile($('h-tier'), list.map(f => ({ key: f.properties.code, v: (f.properties.index - 1) * 100, col: TIER_COL[f.properties.tier], order: TIERS.indexOf(f.properties.tier), tip: `<b>${f.properties.name}</b><br>${f.properties.tier}, ${vsPlain((f.properties.index - 1) * 100)}` })),
    { h: 178, n: 8, fmt: v => v ? signed(v, 0) + '%' : 'median', label: `${list.length} ranked shops by price against the median, from ${signed((list[0].properties.index - 1) * 100)}% to ${signed((list.at(-1).properties.index - 1) * 100)}%` });
  const about = { Budget: '8.5% below the median on average', 'Mid-range': 'close to the median', Premium: '8.5% above the median on average', 'Not ranked': 'sell fewer than 6 of the 9 items, not shown above' };
  $('h-tiers').innerHTML = TIERS.map(t => `<div><dt>${tier(t)}</dt><dd><b>${G.features.filter(f => f.properties.tier === t).length} shops</b>${about[t]}</dd></div>`).join('');
  advice(types, list);
}
const vsPlain = d => Math.abs(d) < .05 ? 'at the median' : `${pct(d)} ${d < 0 ? 'below' : 'above'} the median`;

// Plain-language summary of the analysis, built from the outputs
function advice(types, list) {
  const { D } = db, tc = types[0], te = types.at(-1), first = D.cci[0], last = D.cci.at(-1);
  const fest = Object.fromEntries(D.festival.map(r => [r.festival, r.pct_effect])), rate = Object.fromEntries(D.trend.map(r => [r.item, r.pct_per_year]));
  $('advice').innerHTML = `<div class="five"><h3>Start with the five cheapest shops</h3><p>Lowest prices overall, across the ingredients they sell.</p>
      <ol class="stops">${list.slice(0, 5).map(f => { const p = f.properties; return `<li><button type="button" data-shop="${p.code}">${logo(p)}<span class="who"><b>${p.name}</b><small>${p.district}</small></span><span class="tot"><b class="down">${pct((1 - p.index) * 100, 0)} below</b></span></button></li>`; }).join('')}</ol></div>
    <div>
      <article><h3>Choose a ${low(tc.premise_type)} over a ${low(te.premise_type)}</h3><p>The basket costs ${rm(tc.cost)} at one and ${rm(te.cost)} at the other: ${Math.round(pctVs(te.cost, tc.cost))}% more, every time you restock.</p></article>
      <article><h3>Stock up before the Deepavali run-up</h3><p>In the 3 weeks before Deepavali, prices were about ${pct(fest.Deepavali)} higher. They did not rise before Chinese New Year (${signed(fest['Chinese New Year'], 2)}%) or Hari Raya (${signed(fest['Hari Raya Aidilfitri'], 2)}%).</p></article>
      <article><h3>Watch Nescafe, Milo and fresh milk</h3><p>They rose ${pct(rate['Nescafe 200g'])}, ${pct(rate['Milo 900g'])} and ${pct(rate['Fresh milk 946ml'])} a year. Wheat flour fell ${pct(rate['Wheat flour 1kg'])} and eggs ${pct(rate['Eggs grade B x30'])}. Sugar stays at RM&nbsp;2.85, a controlled price.</p></article>
      <article><h3>Do not wait for prices to fall</h3><p>The basket cost ${rm(first.cost)} in ${mlabel(first.month)} and ${rm(last.cost)} in ${mlabel(last.month)}. Savings come from where you buy.</p></article>
    </div>`;
}

// ---------- overview: chosen ingredient ----------
export function overviewItem() {
  const it = S.pick, c = cheapest(it), med = medianNow(it), b = c[0], p = b.f.properties, n = db.G.features.length;
  const lowest = c.filter(x => x.lp.p === b.lp.p).length, top = c.at(-1).lp.p, same = c.filter(x => Math.abs(x.lp.p - med) < .001).length;
  $('h-item').innerHTML = same > c.length * .8 ? `${same} of ${c.length} shops charge <b>${rm(med)}</b>. The price is controlled, so it hardly matters where you buy it.`
    : `<mark>${rm(b.lp.p)}</mark> at ${shopLink(p)}, ${belowMedian(pctVs(b.lp.p, med))} the Penang median of ${rm(med)}.${lowest > 1 ? ` ${plural(lowest - 1, 'other shop')} charge${lowest === 2 ? 's' : ''} the same.` : ''}`;
  pile($('h-pile'), c.map(x => ({ key: x.f.properties.code, v: x.lp.p, cls: x === b ? 'best' : '', order: x === b ? 1 : 0, tip: `<b>${x.f.properties.name}</b><br>${rm(x.lp.p)}, ${typeName(x.f.properties.type)}` })),
    { h: 300, n: 7, ref: { v: med, text: `Median ${rm(med)}` }, note: { key: p.code, text: rm(b.lp.p) }, label: `${itemLabel(it)} at ${c.length} shops, from ${rm(b.lp.p)} to ${rm(top)}` });
  $('h-pile-note').textContent = `Each dot is a shop. ${c.length} of ${n} shops had ${it === ALL ? 'a price for all 8 ingredients' : 'a price for this item'} in the last 3 months, up to ${mlabel(db.D.months.at(-1))}. The dearest charges ${rm(top)}.`;
  $('h-top').innerHTML = `<ol class="stops">${c.slice(0, 5).map(x => { const q = x.f.properties;
    return `<li><button type="button" data-shop="${q.code}">${logo(q)}<span class="who"><b>${q.name}</b><small>${typeName(q.type)}, ${q.district}</small></span>
      <span class="tot"><b>${rm(x.lp.p)}</b><small>${vsMedian(pctVs(x.lp.p, med))}</small></span></button></li>`; }).join('')}</ol>`;
}

// ---------- supplier ranking ----------
export function supplier() {
  const it = S.pick, c = cheapest(it), med = medianNow(it), q = low($('q3').value.trim());
  $('s-med').textContent = rm(med);
  const rows = c.map((x, i) => ({ ...x, i })).filter(x => !q || low(`${x.f.properties.name} ${x.f.properties.district}`).includes(q)).slice(0, 10);
  $('sup-table').innerHTML = `<thead><tr><th>#</th><th>Supplier</th><th>District</th><th>Tier</th><th class="n">Against the median</th><th class="n">Price</th></tr></thead><tbody>${
    rows.map(x => { const p = x.f.properties, d = pctVs(x.lp.p, med);
      return `<tr data-shop="${p.code}"><td class="rk">${x.i + 1}</td><td class="main"><div class="shop-cell">${logo(p)}<div><button type="button" class="link">${p.name}</button><small>${[typeName(p.type), seen(x.lp.i)].filter(Boolean).join(', ')}</small></div></div></td>
        <td>${p.district}</td><td>${tier(p.tier)}</td><td class="n">${gapBar(d)}${vsMedian(d)}</td><td class="n"><b>${x.i ? rm(x.lp.p) : `<mark>${rm(x.lp.p)}</mark>`}</b></td></tr>`; }).join('')
    || `<tr><td colspan="6" class="empty">No supplier with a recent price matches “${esc($('q3').value)}”. Try part of a name or a district.</td></tr>`}</tbody>`;

  const b = c[0], unit = med - b.lp.p, vol = +$('c-range').value, word = unitWord(it);
  $('c-vol').textContent = plural(vol, word);
  $('c-txt').innerHTML = `At ${shopLink(b.f.properties)} ${it === ALL ? 'the basket' : `a ${word}`} costs ${rm(b.lp.p)}, against a Penang median of ${rm(med)}: ${rm(unit)} less each time.`;
  $('c-m').innerHTML = price(unit * vol * 52 / 12);
  $('c-y').innerHTML = price(unit * vol * 52);
}

let showAll = false, only = '';
function rankTable() {
  const all = ranked(), q = low($('q2').value.trim());
  const hit = all.map((f, i) => ({ p: f.properties, i })).filter(({ p }) => (!only || p.tier === only) && (!q || low(`${p.name} ${p.district} ${p.type}`).includes(q)));
  const rows = showAll || q ? hit : hit.slice(0, 15);
  $('r-tier').innerHTML = ['', ...TIERS.slice(0, 3)].map(t => `<button type="button" data-tier="${t}" class="${t === only ? 'on' : ''}" aria-pressed="${t === only}">${t || 'All'} <small>${t ? all.filter(f => f.properties.tier === t).length : all.length}</small></button>`).join('');
  $('rank-table').innerHTML = `<thead><tr><th>#</th><th>Shop</th><th>Type</th><th>District</th><th>Tier</th><th class="n">Against the median</th></tr></thead><tbody>${
    rows.map(({ p, i }) => { const d = (p.index - 1) * 100; return `<tr data-shop="${p.code}"><td class="rk">${i + 1}</td><td class="main"><div class="shop-cell">${logo(p)}<button type="button" class="link">${p.name}</button></div></td><td>${typeName(p.type)}</td><td>${p.district}</td>
      <td>${tier(p.tier)}</td><td class="n">${gapBar(d)}${vsMedian(d)}</td></tr>`; }).join('')
    || '<tr><td colspan="6" class="empty">No ranked shop matches. Try part of a name, a district or a shop type.</td></tr>'}</tbody>`;
  $('rank-more').hidden = !!q || hit.length <= 15;
  $('rank-more').textContent = showAll ? 'Show the first 15' : `Show all ${hit.length} ${only ? only + ' ' : ''}shops`;
}
export function initRanking() {
  $('c-range').oninput = $('q3').oninput = supplier;
  $('q2').oninput = rankTable;
  $('rank-more').onclick = () => { showAll = !showAll; rankTable(); };
  $('r-tier').onclick = e => { const b = e.target.closest('[data-tier]'); if (!b) return; only = b.dataset.tier; rankTable(); $('r-tier').querySelector(`[data-tier="${only}"]`).focus(); };
  rankTable();
}

// ---------- trends ----------
const verdict = r => r.ci_low_pct > 0 ? 'rise' : r.ci_high_pct < 0 ? 'fall' : '';
export function trends() {
  const { D } = db, when = { 'Chinese New Year': 'January or February', 'Hari Raya Aidilfitri': 'March to May', Deepavali: 'October or November' };
  const fest = [...D.festival].sort((a, b) => b.pct_effect - a.pct_effect), up = fest.filter(r => verdict(r) === 'rise'), [cny, raya, dee] = ['Chinese New Year', 'Hari Raya Aidilfitri', 'Deepavali'].map(k => fest.find(r => r.festival === k));
  $('t-title').textContent = up.length === 1 ? `Prices rise before ${up[0].festival}, and not before the other festivals` : 'Do prices rise before festivals?';
  forest($('fest'), fest.map(r => ({ name: r.festival, sub: when[r.festival], est: r.pct_effect, lo: r.ci_low_pct, hi: r.ci_high_pct, cls: verdict(r) })), { lo: -1, hi: 3, step: 1, d: 2 });
  $('t-dee').innerHTML = `<b>Before Deepavali, stock up early.</b> Prices were ${pct(dee.pct_effect)} higher than on other days. Part of this may be other year-end rises, such as eggs.`;
  $('t-other').innerHTML = `<b>Before Chinese New Year and Hari Raya, there is no need to.</b> Prices moved by ${signed(cny.pct_effect, 2)}% and ${signed(raya.pct_effect, 2)}%, too little to plan around.`;

  const first = D.cci[0], last = D.cci.at(-1), ch = pctVs(last.cost, first.cost), cci = D.months.map(m => D.cci.find(c => c.month.startsWith(m))?.cost ?? null);
  const costs = D.cci.map(c => c.cost);
  $('t-cci').textContent = `The whole basket ${Math.abs(ch) < 1 ? 'ended where it started' : ch > 0 ? 'got dearer' : 'got cheaper'}: ${rm(first.cost)} then, ${rm(last.cost)} now`;
  lineChart($('cci-chart'), [{ name: 'Café Cost Index', values: cci, cls: 's1' }], { h: 300 });

  const rates = [...D.trend].sort((a, b) => b.pct_per_year - a.pct_per_year), n = k => rates.filter(r => verdict(r) === k).length;
  $('t-rates').textContent = `${words(n('rise'))} ingredients are climbing, ${low(words(n('fall')))} are falling`;
  forest($('rates'), rates.map(r => ({ name: r.item, sub: verdict(r) ? '' : 'no clear trend', est: r.pct_per_year, lo: r.ci_low_pct, hi: r.ci_high_pct, cls: verdict(r) })), { lo: -8, hi: 12, step: 4 });

  const order = rates.map(r => r.item), tr = Object.fromEntries(rates.map(r => [r.item, r]));
  $('item-charts').innerHTML = [...D.items].sort((a, b) => order.indexOf(a) - order.indexOf(b)).map(it => { const t = tr[it];
    return `<figure><figcaption><b>${it}</b><span class="${t && verdict(t) ? dirClass(t.pct_per_year) : 'note'}">${t && verdict(t) ? `${signed(t.pct_per_year)}% a year` : 'no clear trend'}</span></figcaption><div data-it="${it}"></div></figure>`; }).join('');
  for (const el of $('item-charts').querySelectorAll('[data-it]')) lineChart(el, [{ name: el.dataset.it, values: D.median[el.dataset.it], cls: 's1' }]);
}
const words = n => ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'][n];

// ---------- data and method: tables read from the R outputs ----------
export function method() {
  const { D } = db, ev = Object.fromEntries(D.evaluation.map(r => [r.measure, r.value])), st = Object.fromEntries(D.stability.map(r => [r.check, r.value]));
  // Cell tint: teal below 1, vermilion above, stronger further away
  const tint = v => { const x = Math.min(1, Math.abs(v - 1) / .24); return `background:color-mix(in srgb, ${v < 1 ? COL.less : COL.more} ${Math.round(x * 42)}%, #fff)`; };
  const order = ['Budget', 'Mid-range', 'Premium'], rows = [...D.centres].sort((a, b) => order.indexOf(a.tier) - order.indexOf(b.tier));
  $('m-centres').innerHTML = `<thead><tr><th>Ingredient</th>${rows.map(r => `<th class="n">${r.tier}</th>`).join('')}</tr></thead><tbody>${D.items.map(it => `<tr><td>${it}</td>${rows.map(r => `<td class="cell" style="${tint(r[it])}">${r[it].toFixed(2)}</td>`).join('')}</tr>`).join('')}</tbody>`;
  $('m-k').innerHTML = `<thead><tr><th>Tiers (k)</th><th class="n">Error within groups (SSE)</th><th class="n">Change</th><th class="n">Silhouette</th></tr></thead><tbody>${D.k_selection.slice(0, 6).map((r, i, a) => `<tr class="${r.k === 3 ? 'pick-k' : ''}"><td>${r.k}${r.k === 3 ? ', chosen' : ''}</td><td class="n">${r.sse.toFixed(2)}</td><td class="n">${i ? signed((r.sse / a[i - 1].sse - 1) * 100, 0) + '%' : '–'}</td><td class="n">${r.silhouette?.toFixed(3) ?? '–'}</td></tr>`).join('')}</tbody>`;
  $('m-stab').innerHTML = `<b>How firm are the tiers?</b> When the analysis was repeated on 200 random resamples, ${st['Shops keeping their tier in >= 90% of bootstraps (%)']}% of shops kept their tier at least nine times in ten. An average silhouette of ${st['Average silhouette, k = 3'].toFixed(2)} is moderate: prices run on a continuous scale, so shops near a boundary could reasonably sit in either tier.`;
  const r2 = ev['R-squared (train, log scale, includes item differences)'], within = ev['R-squared within items (train)'];
  $('m-r2').innerHTML = `The overall R² is ${r2.toFixed(3)}, but most of that only says that Nescafe costs more than sugar. Within a single item, trend, festivals, shop type and district explain about ${Math.round(within * 100)}% of the price variation.`;
  const er = [['Shop’s own last price', ev['MAPE 2026 %: baseline last known shop price']], ['Regression model', ev['MAPE 2026 %: model']], ['Item’s average price', ev['MAPE 2026 %: baseline item average']]];
  $('m-mape').innerHTML = er.map(([t, v], i) => `<span>${t}</span><i class="${i ? '' : 'win'}" style="width:${v / er[2][1] * 100}%"></i><b>${v.toFixed(1)}%</b>`).join('');
  $('help-tiers').innerHTML = TIERS.map(tier).join('');
}
