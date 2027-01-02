// Charts drawn with plain HTML and SVG. Each one measures its container and redraws when the width changes.
import { DIST_RAMP, db, labelSpot, mlabel, rampStep, rm, signed, typeName } from './core.js';

const NS = 'http://www.w3.org/2000/svg';
const calm = matchMedia('(prefers-reduced-motion:reduce)');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------- redraw on resize (also covers charts that start on a hidden page) ----------
const draws = new WeakMap();
const ro = new ResizeObserver(es => requestAnimationFrame(() => { for (const { target, contentRect } of es) run(target, Math.round(contentRect.width)); }));
function run(el, w, force) {
  const d = draws.get(el);
  if (!d || !w || (w === d.w && !force)) return;
  d.w = w; d.fn(w);
}
function responsive(el, fn) {
  draws.set(el, { fn, w: 0 });
  run(el, el.clientWidth, true);
  ro.observe(el);
}

// Round axis steps (1, 2 or 5 times a power of ten) that give about n ticks
function scale(lo, hi, n) {
  const raw = (hi - lo) / n || 1, p = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 5, 10].map(k => k * p).find(s => s >= raw * .999);
  const a = Math.floor(lo / step + 1e-9) * step, b = Math.ceil(hi / step - 1e-9) * step, ticks = [];
  for (let t = a; t <= b + step / 2; t += step) ticks.push(+t.toFixed(6));
  return { lo: a, hi: b, ticks };
}
const short = v => Number.isInteger(v) ? String(v) : v.toFixed(2);

// ---------- shelf rail: price tickets hung at their true position on a ruler ----------
// items: [{ v, html, cls }] in price order. On narrow screens the ruler turns vertical.
export function rail(el, items, { min, max, step, span = null, enter = false }) {
  el.classList.add('rail');
  let first = enter;
  responsive(el, w => {
    const upright = w < 700, ticks = [];
    for (let t = min; t <= max + 1e-9; t += step / 5) ticks.push(+t.toFixed(4));
    el.classList.toggle('upright', upright);
    el.innerHTML = `<div class="strip" aria-hidden="true"></div><svg class="hooks" aria-hidden="true"></svg>${items.map(x => `<div class="label ${x.cls ?? ''}">${x.html}</div>`).join('')}`;
    const strip = el.querySelector('.strip'), hooks = el.querySelector('.hooks'), tags = [...el.querySelectorAll('.label')];
    const size = tags.map(t => upright ? t.offsetHeight : t.offsetWidth);
    const gap = upright ? 10 : 12, edge = upright ? 12 : Math.min(size[0], size.at(-1)) / 2;
    const len = upright ? Math.max(300, size.reduce((a, b) => a + b + gap, 30)) : w;
    const at = v => edge + (v - min) / (max - min) * (len - 2 * edge);

    // Centre each ticket under its price, then push neighbours apart only as far as needed
    const pos = items.map((x, i) => clamp(at(x.v) - size[i] / 2, 0, len - size[i]));
    for (let i = 1; i < pos.length; i++) pos[i] = Math.max(pos[i], pos[i - 1] + size[i - 1] + gap);
    for (let i = pos.length - 1, room = len; i >= 0; i--) { pos[i] = Math.min(pos[i], room - size[i]); room = pos[i] - gap; }

    strip.innerHTML = ticks.map(t => { const big = Math.abs(t / step - Math.round(t / step)) < 1e-6; return `<i class="${big ? 'big' : ''}" style="--at:${at(t).toFixed(1)}px">${big ? `<b>${short(t)}</b>` : ''}</i>`; }).join('');
    const [hw, hh] = upright ? [22, len] : [w, 30];
    hooks.setAttribute('viewBox', `0 0 ${hw} ${hh}`); hooks.style.cssText = `width:${hw}px;height:${hh}px`;
    hooks.innerHTML = items.map((x, i) => { const p = at(x.v), q = clamp(p, pos[i] + 14, pos[i] + size[i] - 14);
      return upright ? `<path d="M0 ${p}H8L${hw} ${q}"/>` : `<path d="M${p} 0V10L${q} ${hh}"/>`; }).join('');
    tags.forEach((t, i) => t.style.transform = upright ? `translateY(${pos[i]}px)` : `translateX(${pos[i]}px)`);
    el.style.height = upright ? len + 'px' : '';
    if (!upright) el.style.setProperty('--tag', Math.max(...tags.map(t => t.offsetHeight)) + 'px');
    if (span && !upright) strip.insertAdjacentHTML('beforeend', `<span class="span" style="left:${at(span.from)}px;width:${at(span.to) - at(span.from)}px"><em>${span.text}</em></span>`);

    // First view only: every ticket leaves the cheapest price and travels to its own, so the gap is seen opening
    if (first && !calm.matches) {
      const axis = upright ? 'Y' : 'X', o = { duration: 900, easing: 'cubic-bezier(.77,0,.175,1)', fill: 'backwards' };
      tags.forEach((t, i) => i && t.animate([{ transform: `translate${axis}(${pos[0]}px)`, opacity: 0 }, { opacity: 1, offset: .35 }, { transform: t.style.transform, opacity: 1 }], { ...o, delay: 150 }));
      hooks.querySelectorAll('path').forEach((p, i) => i && p.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 250, delay: 950, fill: 'backwards' }));
      strip.querySelector('.span')?.animate([{ clipPath: 'inset(-40px 100% -10px 0)' }, { clipPath: 'inset(-40px 0 -10px 0)' }], { ...o, delay: 150 });
    }
    first = false;
  });
}

// ---------- pile: one dot per shop, stacked where prices coincide ----------
// dots: [{ key, v, col, cls, tip, order }]. Dots keep their identity between draws, so they travel when the data changes.
export function pile(el, dots, { h = 230, n = 7, fmt = short, ref = null, label = '', note = null }) {
  el.classList.add('pile');
  if (!el._dots) {
    el.innerHTML = `<svg role="img"><g class="axis"></g><g class="dots"></g><g class="over"></g></svg><div class="tip" hidden></div>`;
    el._dots = new Map();
  }
  const svg = el.querySelector('svg'), tip = el.querySelector('.tip'), vals = dots.map(d => d.v);
  svg.setAttribute('aria-label', label);
  const s = scale(Math.min(...vals, ref?.v ?? Infinity), Math.max(...vals, ref?.v ?? -Infinity), n);
  const sortd = [...dots].sort((a, b) => a.v - b.v || (a.order ?? 0) - (b.order ?? 0));
  let placed = [];

  responsive(el, w => {
    const top = 34, base = h - 30, side = 16, x = v => side + (v - s.lo) / (s.hi - s.lo) * (w - 2 * side);
    // Largest dot whose tallest stack still fits
    let r = w < 560 ? 5 : 6.5, cols;
    for (; r > 1.6; r -= .25) {
      cols = new Map();
      for (const d of sortd) { const c = Math.round(x(d.v) / (2 * r + 1)); cols.set(c, (cols.get(c) ?? 0) + 1); }
      if (Math.max(...cols.values()) * (2 * r + 1) <= base - top) break;
    }
    const g = 2 * r + 1, seen = new Map();
    const order = [...sortd].sort((a, b) => Math.round(x(a.v) / g) - Math.round(x(b.v) / g) || (a.order ?? 0) - (b.order ?? 0) || a.v - b.v);
    placed = order.map(d => { const c = Math.round(x(d.v) / g), k = seen.get(c) ?? 0; seen.set(c, k + 1); return { ...d, x: c * g, y: base - r - 2 - k * g }; });

    svg.setAttribute('viewBox', `0 0 ${w} ${h}`); svg.style.height = h + 'px';
    const every = (w - 2 * side) / (s.ticks.length - 1) < 46 ? 2 : 1;
    const rx = ref && x(ref.v), right = ref && rx > w * .62, best = note && placed.find(d => d.key === note.key);
    // Label of the best price sits above its neighbours, joined to its dot by a thin line
    const by = best && Math.min(...placed.filter(d => Math.abs(d.x - best.x) < 76).map(d => d.y)) - r - 10;
    svg.querySelector('.axis').innerHTML = (ref ? `<line class="ref" x1="${rx}" x2="${rx}" y1="12" y2="${base}"/>` : '') + (best ? `<line class="lead" x1="${best.x}" x2="${best.x}" y1="${by + 5}" y2="${best.y}"/>` : '') + `<line x1="0" x2="${w}" y1="${base}" y2="${base}"/>` + s.ticks.map((t, i) => `<line x1="${x(t)}" x2="${x(t)}" y1="${base}" y2="${base + 6}"/>${i % every ? '' : `<text x="${x(t)}" y="${base + 22}" text-anchor="middle">${fmt(t)}</text>`}`).join('');
    const old = el._dots, next = new Map(), box = svg.querySelector('.dots');
    for (const d of placed) {
      let c = old.get(d.key);
      if (!c) { c = document.createElementNS(NS, 'circle'); c.dataset.shop = d.key; box.append(c); }
      old.delete(d.key); next.set(d.key, c);
      c.setAttribute('r', r); c.setAttribute('class', d.cls ?? ''); c.style.fill = d.col ?? '';
      c.style.transform = `translate(${d.x.toFixed(1)}px,${d.y.toFixed(1)}px)`;
    }
    old.forEach(c => c.remove()); el._dots = next;
    svg.querySelector('.over').innerHTML = (ref ? `<text class="ref" x="${rx + (right ? -8 : 8)}" y="23" text-anchor="${right ? 'end' : 'start'}">${ref.text}</text>` : '') + (best ? `<text class="best" x="${Math.max(0, best.x - r)}" y="${by}">${note.text}</text>` : '');
  });

  const near = e => { const b = svg.getBoundingClientRect(), px = e.clientX - b.left, py = e.clientY - b.top;
    return placed.reduce((a, d) => { const q = Math.hypot(d.x - px, d.y - py); return q < a.q ? { d, q } : a; }, { q: 26 }).d; };
  let on = null;
  const hide = () => { on?.classList.remove('on'); on = null; tip.hidden = true; svg.style.cursor = ''; };
  svg.onpointermove = svg.onpointerdown = e => {
    const d = near(e); if (!d) return hide();
    const c = el._dots.get(d.key); if (c !== on) { on?.classList.remove('on'); (on = c).classList.add('on'); }
    svg.style.cursor = 'pointer'; tip.hidden = false; tip.innerHTML = d.tip;
    tip.style.left = clamp(d.x - tip.offsetWidth / 2, 0, el.clientWidth - tip.offsetWidth) + 'px';
    tip.style.top = d.y - tip.offsetHeight - 14 + 'px';
  };
  svg.onpointerleave = hide;
  // A mouse click opens the nearest shop. A tap only shows its name, because the lists below open shops by touch.
  svg.onclick = e => { if (e.pointerType === 'touch') return e.stopPropagation(); if (e.target.dataset.shop) return; const d = near(e); if (d) { e.stopPropagation(); el._dots.get(d.key).dispatchEvent(new MouseEvent('click', { bubbles: true })); } };
}

// ---------- dot rows: costs on one shared, labelled axis ----------
// Position is used instead of bar length: the costs differ by 10 to 20%, and bars would need a cut axis that exaggerates it.
export function dotPlot(el, rows, key, { attr = '', band = null } = {}) {
  const all = [...db.D.cci_type, ...db.D.cci_district].map(r => r.cost), s = scale(Math.min(...all), Math.max(...all), 4);
  const x = v => (v - s.lo) / (s.hi - s.lo) * 100, tag = attr ? 'button type="button"' : 'div', end = attr ? 'button' : 'div';
  el.innerHTML = `<div class="dots-list">${band ? `<div class="dot-row range"><span class="nm">${band.name}</span><span class="lane"><i class="bar" style="left:${x(band.lo)}%;width:${x(band.hi) - x(band.lo)}%"></i></span><span class="val">${band.text}</span></div>` : ''}
    ${rows.map((r, i) => `<${tag} class="dot-row" ${attr ? `${attr}="${r[key]}"` : ''}><span class="nm">${typeName(r[key])}</span><span class="lane"><i class="pt ${i ? '' : 'best'}" style="left:${x(r.cost)}%"></i></span><span class="val">${rm(r.cost)}</span></${end}>`).join('')}
    <div class="dot-row ruler" aria-hidden="true"><span></span><span class="lane">${s.ticks.map(t => `<em style="left:${x(t)}%">${t}</em>`).join('')}</span><span class="val">RM</span></div></div>`;
}

// ---------- estimates with their 95% confidence interval, against zero ----------
export function forest(el, rows, { lo, hi, step, d = 1 }) {
  const x = v => (v - lo) / (hi - lo) * 100, ticks = []; for (let t = lo; t <= hi; t += step) ticks.push(t);
  el.innerHTML = `<div class="forest">${rows.map(r => `<div class="f-row ${r.cls}"><span class="nm">${r.name}${r.sub ? `<small>${r.sub}</small>` : ''}</span>
      <span class="lane" style="--zero:${x(0)}%"><i class="ci" style="left:${x(r.lo)}%;width:${x(r.hi) - x(r.lo)}%"></i><i class="pt" style="left:${x(r.est)}%"></i></span>
      <span class="val"><b>${signed(r.est, d)}%</b><small>${signed(r.lo, d)} to ${signed(r.hi, d)}</small></span></div>`).join('')}
    <div class="f-row ruler" aria-hidden="true"><span></span><span class="lane">${ticks.map(t => `<em style="left:${x(t)}%">${t ? signed(t, 0) + '%' : '0'}</em>`).join('')}</span><span></span></div></div>`;
  fromZero(el, rows, x);
}
// Each estimate starts at "no effect" and travels to its value, so direction and size are seen at once. Only the first time
function fromZero(el, rows, x) {
  if (calm.matches || el.dataset.seen) return;
  const seen = new IntersectionObserver(([e]) => {
    if (!e.isIntersecting) return;
    seen.disconnect(); el.dataset.seen = 1;
    el.querySelectorAll('.f-row:not(.ruler)').forEach((row, i) => {
      const r = rows[i], lane = row.querySelector('.lane').offsetWidth, mid = (x(r.lo) + x(r.hi)) / 2;
      const o = { duration: 600, delay: 120 + i * 60, easing: 'cubic-bezier(.23,1,.32,1)', fill: 'backwards' };
      row.querySelector('.pt').animate([{ transform: `translateX(${(x(0) - x(r.est)) / 100 * lane}px)` }, { transform: 'none' }], o);
      row.querySelector('.ci').animate([{ transform: `translateX(${(x(0) - mid) / 100 * lane}px) scaleX(0)` }, { transform: 'none' }], o);
    });
  }, { threshold: .4 });
  seen.observe(el);
}

// ---------- monthly lines ----------
const pathOf = (s, x, y) => s.reduce((a, v, i) => v == null ? a : a + (s[i - 1] == null ? 'M' : 'L') + x(i).toFixed(1) + ',' + y(v).toFixed(1), '');
// A lone month between two gaps has no line, so draw it as a dot
const lone = (s, x, y, cls) => s.map((v, i) => v != null && s[i - 1] == null && s[i + 1] == null ? `<circle class="${cls}" cx="${x(i)}" cy="${y(v)}" r="2"/>` : '').join('');

// series: [{ name, values, cls }]. Point at it, or use the arrow keys, to read a month.
export function lineChart(el, series, { h = 170, mark = null, end = true, name = series[0].name } = {}) {
  const months = db.D.months, n = months.length, vals = series.flatMap(s => s.values).filter(v => v != null);
  if (!vals.length) { draws.delete(el); el.innerHTML = '<p class="note">No prices recorded.</p>'; return; }
  const min = Math.min(...vals), max = Math.max(...vals), flat = max - min < .05;
  const s = flat ? { lo: min - 1, hi: max + 1, ticks: [max] } : scale(min, max, h > 200 ? 4 : 3);
  const last = series[0].values.findLastIndex(v => v != null), fmt = v => s.ticks.every(Number.isInteger) ? String(v) : v.toFixed(2);
  el.classList.add('line');
  responsive(el, W => {
    const P = { l: 40, r: end ? 46 : 8, t: 10, b: 26 }, x = i => P.l + i * (W - P.l - P.r) / (n - 1), y = v => h - P.b - (v - s.lo) / (s.hi - s.lo) * (h - P.t - P.b);
    const jan = months.map((m, i) => m.endsWith('-01') ? i : -1).filter(i => i >= 0);
    el.innerHTML = `<svg viewBox="0 0 ${W} ${h}" height="${h}" tabindex="0" role="img" aria-label="${name}: ${rm(min)} to ${rm(max)} between 2023 and 2026. Use the left and right arrow keys to read each month.">
      ${s.ticks.map(t => `<line class="grid" x1="${P.l}" x2="${W - P.r}" y1="${y(t)}" y2="${y(t)}"/><text x="${P.l - 8}" y="${y(t) + 4}" text-anchor="end">${fmt(t)}</text>`).join('')}
      ${jan.map(i => `<line class="tick" x1="${x(i)}" x2="${x(i)}" y1="${h - P.b}" y2="${h - P.b + 5}"/><text x="${x(i)}" y="${h - 5}">${months[i].slice(0, 4)}</text>`).join('')}
      ${mark == null ? '' : `<line class="mark" x1="${x(mark)}" x2="${x(mark)}" y1="${P.t}" y2="${h - P.b}"/>`}
      ${[...series].reverse().map(q => `<path class="${q.cls}" d="${pathOf(q.values, x, y)}"/>${lone(q.values, x, y, q.cls)}`).join('')}
      ${end && last >= 0 ? `<circle class="end" cx="${x(last)}" cy="${y(series[0].values[last])}" r="4"/><text class="end" x="${x(last) + 9}" y="${y(series[0].values[last]) + 4}">${series[0].values[last].toFixed(2)}</text>` : ''}
      <line class="cursor" y1="${P.t}" y2="${h - P.b}" visibility="hidden"/></svg><div class="tip" hidden></div><span class="sr" aria-live="polite"></span>`;
    const svg = el.querySelector('svg'), tip = el.querySelector('.tip'), cur = el.querySelector('.cursor'), say = el.querySelector('.sr');
    let at = null;
    const show = i => {
      at = clamp(i, 0, n - 1);
      cur.setAttribute('x1', x(at)); cur.setAttribute('x2', x(at)); cur.setAttribute('visibility', 'visible');
      tip.hidden = false;
      tip.innerHTML = `${mlabel(months[at])}${series.map(q => `<br>${series.length > 1 ? q.name + ' ' : ''}<b>${q.values[at] == null ? 'no price' : rm(q.values[at])}</b>`).join('')}`;
      tip.style.left = clamp(x(at) - tip.offsetWidth / 2, 0, W - tip.offsetWidth) + 'px';
    };
    const hide = () => { at = null; tip.hidden = true; cur.setAttribute('visibility', 'hidden'); };
    svg.onpointermove = svg.onpointerdown = e => show(Math.round((e.clientX - svg.getBoundingClientRect().left - P.l) / (W - P.l - P.r) * (n - 1)));
    svg.onpointerleave = svg.onblur = hide;
    svg.onkeydown = e => { const k = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (!k) return; e.preventDefault(); show((at ?? last - k) + k); say.textContent = tip.textContent; };
  });
}

// ---------- the five districts, drawn from the same boundaries as the map ----------
export function penang(el, rows) {
  const k = Math.cos(5.35 * Math.PI / 180), polys = f => f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
  const pts = db.B.features.flatMap(f => polys(f).flatMap(p => p[0])), [xs, ys] = [pts.map(p => p[0] * k), pts.map(p => -p[1])];
  const x0 = Math.min(...xs), y0 = Math.min(...ys), W = 460, z = W / (Math.max(...xs) - x0), H = (Math.max(...ys) - y0) * z;
  const xy = ([a, b]) => [(a * k - x0) * z, (-b - y0) * z], cost = Object.fromEntries(rows.map(r => [r.district, r.cost])), vs = rows.map(r => r.cost);
  const shapes = db.B.features.map(f => { const d = f.properties.district;
    return { d, step: rampStep(cost[d], vs), path: polys(f).map(p => 'M' + p[0].map(q => xy(q).map(v => v.toFixed(1)).join(' ')).join('L') + 'Z').join(''), c: xy(labelSpot(f)) }; });
  el.innerHTML = `<svg viewBox="-4 -4 ${W + 8} ${H + 8}" role="img" aria-label="Map of Penang. ${rows.map(r => `${r.district} ${rm(r.cost)}`).join(', ')}">
    ${shapes.map(s => `<path data-district="${s.d}" d="${s.path}" style="fill:${DIST_RAMP[s.step]}"/>`).join('')}
    <g class="shops">${db.G.features.map(f => { const [a, b] = xy(f.geometry.coordinates); return `<circle cx="${a.toFixed(1)}" cy="${b.toFixed(1)}" r="2.1"/>`; }).join('')}</g>
    ${shapes.map(s => `<g class="name" transform="translate(${s.c[0].toFixed(0)} ${s.c[1].toFixed(0)})">${s.d.replace('Seberang Perai ', 'Seberang Perai|').split('|').map((t, i, a) => `<text y="${(i - a.length) * 17}">${t}</text>`).join('')}<text class="cost" y="12">${cost[s.d].toFixed(2)}</text></g>`).join('')}</svg>`;
}

// ---------- small marks used inside tables ----------
// Distance from the Penang median, which is the zero line, so bar length is honest
export const gapBar = (d, max = 18) => `<span class="gap-bar" aria-hidden="true"><i class="${d < 0 ? 'less' : 'more'}" style="width:${Math.min(50, Math.abs(d) / max * 50)}%"></i></span>`;

// Path of a series stretched over the time slider
export const sparkPath = (s, W, H) => { const v = s.filter(q => q != null), lo = Math.min(...v), hi = Math.max(...v); return pathOf(s, i => i / (s.length - 1) * W, q => H - 2 - (q - lo) / (hi - lo || 1) * (H - 4)); };
