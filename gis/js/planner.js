// Shopping planner: cheapest single shop for a list, and cheapest shop per item.
import { $, S, belowMedian, db, dirClass, distTxt, km, kmTxt, lastPrice, locate, medianNow, pctVs, plural, price, rm, seen, signed, typeName, logo } from './core.js';
import { rail } from './charts.js';

const PL = { qty: {}, district: '', type: '', recent: 3 };
const calm = matchMedia('(prefers-reduced-motion:reduce)');
let shown = null;                 // the shop last recommended
const START = ['Eggs grade B x30', 'Sugar 1kg', 'Sweetened creamer 500g', 'Nescafe 200g'];

const gain = (v, ref) => { const d = ref - v; return Math.abs(d) < .005 ? 'the typical price' : `<span class="${dirClass(-d)}">${rm(Math.abs(d))} ${d > 0 ? 'less' : 'more'}</span>`; };
const where = f => [typeName(f.properties.type), f.properties.district, distTxt(f)].filter(Boolean).join(', ');
const link = p => `<button type="button" class="link" data-shop="${p.code}">${p.name}</button>`;

function stopRow(x, total) {
  const p = x.f.properties;
  return `<li><button type="button" data-shop="${p.code}">${logo(p)}<span class="who"><b>${p.name}</b><small>${where(x.f)}</small>${x.miss.length ? `<small>Missing: ${x.miss.join(', ')}</small>` : ''}</span>
    <span class="tot"><b>${rm(x.tot)}</b><small>${x.miss.length ? 'for the items it has' : gain(x.tot, total)}</small></span></button></li>`;
}

// Itemised cost of the whole list at one shop
function receipt(x, items, total) {
  return `<div class="receipt"><table><caption class="sr">Your list at ${x.f.properties.name}</caption><tbody>${items.map(it => { const lp = lastPrice(x.f, it, PL.recent);
      return `<tr><td>${it}<small>${[PL.qty[it] > 1 ? `${PL.qty[it]} × ${rm(lp.p)}` : '', seen(lp.i)].filter(Boolean).join(', ')}</small></td><td class="n">${(lp.p * PL.qty[it]).toFixed(2)}</td></tr>`; }).join('')}</tbody>
    <tfoot><tr class="total"><td>Total</td><td class="n">${price(x.tot)}</td></tr><tr><td>Typical Penang price</td><td class="n">${total.toFixed(2)}</td></tr><tr class="total"><td>${x.tot <= total ? 'You save' : 'You pay more'}</td><td class="n ${dirClass(x.tot - total)}">${rm(Math.abs(total - x.tot))}</td></tr></tfoot></table></div>`;
}

export function planner() {
  const out = $('pl-out'), bar = $('pl-bar'), items = db.D.items.filter(it => PL.qty[it] > 0);
  const empty = (title, text) => { out.innerHTML = `<div class="empty"><h2>${title}</h2><p>${text}</p></div>`; bar.textContent = title; $('pl-say').textContent = title; };
  if (!items.length) return empty('Your list is empty', 'Tick at least one ingredient to see where it is cheapest.');

  const shops = db.G.features.filter(f => (!PL.district || f.properties.district === PL.district) && (!PL.type || f.properties.type === PL.type) && (!S.me || km(f) <= S.maxKm));
  if (!shops.length) return empty('No shops match', S.me
    ? `The nearest recorded shop is ${kmTxt(Math.min(...db.G.features.map(km)))} away. Widen the distance; the planner only covers Penang.`
    : 'Try another district or shop type.');

  const total = items.reduce((a, it) => a + PL.qty[it] * medianNow(it), 0);
  const per = items.map(it => ({ it, best: shops.map(f => ({ f, lp: lastPrice(f, it, PL.recent) })).filter(x => x.lp)
    .sort((a, b) => a.lp.p - b.lp.p || (km(a.f) ?? 0) - (km(b.f) ?? 0)).slice(0, 3) }));
  const found = per.filter(x => x.best.length);
  const split = found.reduce((a, x) => a + PL.qty[x.it] * x.best[0].lp.p, 0);
  const trips = new Set(found.map(x => x.best[0].f.properties.code)).size;

  const stops = shops.map(f => {
    let tot = 0; const miss = [];
    for (const it of items) { const lp = lastPrice(f, it, PL.recent); lp ? tot += PL.qty[it] * lp.p : miss.push(it); }
    return { f, tot, miss };
  }).filter(x => x.miss.length < items.length);
  const full = stops.filter(x => !x.miss.length).sort((a, b) => a.tot - b.tot);
  const part = stops.filter(x => x.miss.length).sort((a, b) => a.miss.length - b.miss.length || a.tot - b.tot).slice(0, 5);
  const best = full[0], complete = found.length === items.length, p = best?.f.properties;

  // The three ways to buy the list can only share a ruler when each one covers every item
  const ways = [best && { v: best.tot, t: 'One shop', s: 'everything in one trip' }, complete && trips > 1 && { v: split, t: plural(trips, 'shop'), s: 'each item at its cheapest' }, { v: total, t: 'Typical price', s: 'every item at the median' }].filter(Boolean).sort((a, b) => a.v - b.v);
  const showRail = ways.length > 1 && ways.at(-1).v - ways[0].v > .01;

  out.innerHTML = `<div class="verdict">${best
      ? `<h2>Buy it all at ${link(p)}</h2><p>${where(best.f)}. ${best.tot < total - .005 ? `Your list costs ${belowMedian(pctVs(best.tot, total))} typical Penang prices.` : 'No shop here beats typical Penang prices for this list.'} ${complete && trips > 1 && best.tot - split > .005 ? `Going to ${plural(trips, 'shop')} instead would save another ${rm(best.tot - split)}.` : complete && trips === 1 ? 'It is also the cheapest for every single item.' : ''}</p>`
      : `<h2>No single shop here has everything</h2><p>${part.length ? 'Split the list, or pick one of the shops that come closest.' : 'Try a longer period or a wider area.'}</p>`}</div>
    ${showRail ? '<div id="pl-rail"></div>' : ''}
    <div class="trip">${best ? `<div><h3>Your list there</h3>${receipt(best, items, total)}</div>` : ''}
      ${full.length !== 1 ? `<div><h3>${best ? 'Next cheapest with everything' : 'Closest matches'}</h3><ol class="stops plain">${(best ? full.slice(1, 6) : part).map(x => stopRow(x, total)).join('')}</ol></div>` : ''}</div>
    <section><h3>Cheapest shop for each item</h3>
      <table class="list stack priced"><thead><tr><th>Item</th><th>Cheapest shop</th><th>Also cheap</th><th class="n">Against the median</th><th class="n">Price</th></tr></thead><tbody>
      ${per.map(x => {
        if (!x.best.length) return `<tr><td class="main"><b>${x.it}</b></td><td colspan="4" class="note">No recent price in this area</td></tr>`;
        const b = x.best[0], q = b.f.properties, d = pctVs(b.lp.p, medianNow(x.it));
        return `<tr data-shop="${q.code}"><td class="main"><b>${x.it}</b></td><td>${link(q)}<small>${[q.district, distTxt(b.f), seen(b.lp.i)].filter(Boolean).join(', ')}</small></td>
          <td class="also">${x.best.slice(1).map(y => `<small>${y.f.properties.name} ${rm(y.lp.p)}</small>`).join('')}</td>
          <td class="n ${dirClass(Math.round(d))}">${signed(d, 0)}%</td><td class="n"><b>${rm(b.lp.p)}</b></td></tr>`;
      }).join('')}</tbody></table></section>`;

  const answer = best ? p.code : 'none';
  if (shown != null && shown !== answer && !calm.matches) out.querySelector('.verdict').animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'cubic-bezier(.23,1,.32,1)' });
  shown = answer;
  if (showRail) {
    const lo = ways[0].v, hi = ways.at(-1).v, step = [.5, 1, 2, 5, 10, 20, 50, 100, 200].find(s => (hi - lo) / s <= 5) ?? 500;
    rail($('pl-rail'), ways.map((w, i) => ({ v: w.v, cls: i ? '' : 'best', html: `<b>${w.t}</b>${price(w.v)}<small>${w.s}</small>` })), { min: Math.floor(lo / step) * step, max: Math.ceil(hi / step) * step, step });
  }
  bar.innerHTML = best ? `<span>One shop <b>${rm(best.tot)}</b></span><span>See where</span>` : '<span>No single shop has everything</span><span>See options</span>';
  $('pl-say').textContent = best ? `${p.name}, ${rm(best.tot)} for everything` : 'No single shop has everything';
}

export function initPlanner() {
  const box = $('pl-items');
  START.forEach(it => { if (db.D.items.includes(it)) PL.qty[it] = 1; });
  box.innerHTML = db.D.items.map((it, i) => `<div class="pick" data-it="${it}"><label><input type="checkbox" id="pl-i${i}"><span>${it}<small>typically ${rm(medianNow(it))}</small></span></label>
      <span class="qty"><button type="button" data-d="-1" aria-label="One less ${it}">−</button><output>1</output><button type="button" data-d="1" aria-label="One more ${it}">+</button></span></div>`).join('');
  const sync = () => {
    for (const el of box.children) {
      const n = PL.qty[el.dataset.it] || 0, min = el.querySelector('[data-d="-1"]');
      el.classList.toggle('on', n > 0);
      el.querySelector('input').checked = n > 0;
      el.querySelector('output').textContent = n || 1;
      min.disabled = n <= 1;
    }
    planner();
  };
  box.onchange = e => { PL.qty[e.target.closest('.pick').dataset.it] = e.target.checked ? 1 : 0; sync(); };
  box.onclick = e => {
    const b = e.target.closest('[data-d]'); if (!b) return;
    const it = b.closest('.pick').dataset.it;
    PL.qty[it] = Math.max(1, (PL.qty[it] || 1) + +b.dataset.d); sync();
  };
  $('pl-all').onclick = () => { db.D.items.forEach(it => PL.qty[it] ||= 1); sync(); };
  $('pl-none').onclick = () => { PL.qty = {}; sync(); };
  $('pl-form').onsubmit = e => e.preventDefault();

  const options = k => [...new Set(db.G.features.map(f => f.properties[k]))].sort().map(v => `<option value="${v}">${typeName(v)}</option>`).join('');
  $('pl-district').innerHTML += options('district');
  $('pl-type').innerHTML += options('type');
  for (const k of ['district', 'type']) $(`pl-${k}`).onchange = e => { PL[k] = e.target.value; planner(); };
  $('pl-recent').onchange = e => { PL.recent = +e.target.value; planner(); };
  $('pl-km').oninput = e => { S.maxKm = +e.target.value; $('pl-km-v').textContent = S.maxKm; document.dispatchEvent(new Event('capen:location')); };
  $('pl-loc').onclick = async () => {
    $('pl-loc-msg').textContent = 'Finding your location…';
    try { await locate(); document.dispatchEvent(new Event('capen:location')); } catch (msg) { $('pl-loc-msg').textContent = msg; }
  };
  document.addEventListener('capen:location', () => {
    $('pl-dist-row').hidden = false;
    $('pl-loc').querySelector('span').textContent = 'Update my location';
    $('pl-loc-msg').textContent = 'Showing shops near you. Your location stays in this browser.';
    planner();
  });
  $('pl-bar').onclick = () => $('pl-out').scrollIntoView({ block: 'start' });
  new IntersectionObserver(([e]) => $('pl-bar').classList.toggle('off', e.isIntersecting), { rootMargin: '0px 0px -30% 0px' }).observe($('pl-out'));
  sync();
}
