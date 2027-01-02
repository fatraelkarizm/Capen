// Starts the site: loads the data, fills the pages, and handles navigation shared by all of them.
import { $, ALL, S, db, itemLabel, loadData, mlabel, tintRamp } from './core.js';
import { initRanking, method, overview, overviewItem, supplier, trends } from './pages.js';
import { initPlanner } from './planner.js';
import { ensureMap, goDistrict, goShop, initMap, render } from './map.js';

const OLD = { dec: 'home', fest: 'trend' };       // links to pages that were merged
const PAGES = ['home', 'plan', 'map', 'trend', 'rank', 'about'];
const scrolls = {};                                // where each page was left
let now = null;

// "#about/limits" opens the page and then the section
function route() {
  const [h, part] = (location.hash.slice(1) || 'home').split('/'), v = PAGES.includes(OLD[h] ?? h) ? OLD[h] ?? h : 'home';
  if (v !== now) {
    if (now) scrolls[now] = scrollY;
    for (const el of document.querySelectorAll('.view')) el.classList.toggle('on', el.id === 'v-' + v);
    for (const a of document.querySelectorAll('a[data-v]')) a.dataset.v === v ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
    document.body.classList.toggle('on-map', v === 'map');
    document.title = v === 'home' ? 'Capen GIS: café ingredient prices in Penang' : `${$('v-' + v).dataset.title} | Capen GIS`;
    markNav(now !== null);
    document.body.classList.toggle('moved', now !== null);   // no fade on the first page
    scrollTo({ top: part ? 0 : scrolls[v] ?? 0, behavior: 'instant' });
    now = v;
    if (v === 'map') ensureMap().catch(() => null);
  }
  if (part) $('s-' + part)?.scrollIntoView();
}

// The marker under the current link slides from page to page
function markNav(move = false) {
  const nav = $('nav'), mark = $('nav-mark'), a = nav.querySelector('[aria-current]'), b = a?.getBoundingClientRect();
  mark.hidden = !b?.width;
  if (!b?.width) return;
  if (!move) { mark.style.transition = 'none'; requestAnimationFrame(() => requestAnimationFrame(() => mark.style.transition = '')); }
  mark.style.transform = `translateX(${b.left - nav.getBoundingClientRect().left}px) scaleX(${b.width / 100})`;
}

// One ingredient choice drives the overview, the ranking and the map
function setItem(it) {
  S.pick = it;
  if (it === ALL) { S.mode = 'tier'; S.rank = 'basket'; } else { S.item = it; S.rank = 'item'; }
  document.querySelectorAll('.item-sel').forEach(el => el.value = it);
  document.querySelectorAll('.itm').forEach(el => el.textContent = itemLabel(it));
  overviewItem(); supplier(); render();
}

function wire() {
  for (const el of document.querySelectorAll('.item-sel')) {
    el.innerHTML = db.D.items.map(i => `<option>${i}</option>`).join('') + `<option value="${ALL}">${el.closest('.field') ? 'The' : 'the'} basket of 8</option>`;
    el.onchange = () => setItem(el.value);
  }
  document.querySelectorAll('.snap').forEach(el => el.textContent = mlabel(db.D.months.at(-1)));
  $('help-ramp').innerHTML = tintRamp();
  document.addEventListener('capen:item', e => e.detail && setItem(e.detail));

  // Any element with data-shop or data-district opens it on the map
  document.addEventListener('click', e => {
    const s = e.target.closest('[data-shop]'), d = e.target.closest('[data-district]');
    if (!s && !d) return;
    if (location.hash !== '#map') { location.hash = 'map'; route(); }   // show the map first, so it knows its size
    s ? goShop(+s.dataset.shop) : goDistrict(d.dataset.district);
  });

  // Table of contents follows the section being read
  const links = [...document.querySelectorAll('.toc a')], secs = links.map(a => $('s-' + a.hash.split('/')[1]));
  const io = new IntersectionObserver(() => {
    const i = Math.max(0, secs.findLastIndex(s => s.getBoundingClientRect().top < innerHeight * .35));
    links.forEach((a, k) => a.classList.toggle('on', k === i));
  }, { rootMargin: '-34% 0px -65% 0px' });
  secs.forEach(s => io.observe(s));
  // Following the same section link twice does not change the address, so scroll here as well
  for (const a of links) a.onclick = () => $('s-' + a.hash.split('/')[1]).scrollIntoView();
}

function wireChrome() {
  const help = $('help');
  document.querySelectorAll('[data-help]').forEach(b => b.onclick = () => help.showModal());
  help.onclick = e => { if (e.target === help || e.target.closest('[data-help-close]')) help.close(); };
  history.scrollRestoration = 'manual';
  new ResizeObserver(() => markNav()).observe($('nav'));
  document.fonts?.ready.then(() => markNav());
}

wireChrome();
try {
  await loadData();
  S.t = db.D.months.length - 1;
  S.item = S.pick = db.D.items.includes('Eggs grade B x30') ? 'Eggs grade B x30' : db.D.items[0];
  $('status').hidden = true;
  wire(); initMap(); initPlanner();
  addEventListener('hashchange', route);
  route();                                         // show the page first, so its charts can measure themselves
  overview(); initRanking(); setItem(S.pick); trends(); method();
  if (location.hash.includes('/')) route();
} catch (err) {
  console.error(err);
  $('status').hidden = false;
  $('status').innerHTML = 'The prices could not load. Check your connection, then <a href="">reload the page</a>.';
}
