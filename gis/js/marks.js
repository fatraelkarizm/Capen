// Marker artwork, painted once on a canvas and handed to the map as images.
// An image is named after what it shows: "dot|colour|ring|exact", "pin|colour", "sel|colour", "mix|n|less|mid|more|none".
import { COL } from './core.js';

const INK = '#10231f', NONE = '#c9d2ce';
export const ratio = Math.min(3, Math.max(2, Math.ceil(devicePixelRatio)));

function canvas(w, h, draw) {
  const c = Object.assign(document.createElement('canvas'), { width: w * ratio, height: h * ratio }), g = c.getContext('2d');
  g.scale(ratio, ratio); draw(g, w / 2, h / 2);
  return g.getImageData(0, 0, c.width, c.height);
}
const shadow = (g, on = true) => { g.shadowColor = on ? 'rgba(7,32,28,.38)' : 'transparent'; g.shadowBlur = 3 * ratio; g.shadowOffsetY = ratio; };
const disc = (g, x, y, r, fill) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = fill; g.fill(); };
const ringed = (g, x, y, r, fill, ring, w) => { shadow(g); disc(g, x, y, r + w, ring); shadow(g, false); disc(g, x, y, r, fill); };

const ART = {
  // Exact position: a solid dot. Approximate: a small core in a soft, broken circle.
  dot: (colour, ring, exact) => exact === '1'
    ? canvas(28, 28, (g, x, y) => { ringed(g, x, y, 7.5, colour, '#fff', 2.2); if (ring !== '#fff') { g.beginPath(); g.arc(x, y, 7, 0, 7); g.strokeStyle = ring; g.lineWidth = 2; g.stroke(); } })
    : canvas(36, 36, (g, x, y) => {
      const c = ring === '#fff' ? colour : ring;
      g.globalAlpha = .2; disc(g, x, y, 14, c); g.globalAlpha = .85;
      g.beginPath(); g.arc(x, y, 14, 0, 7); g.setLineDash([3.2, 2.7]); g.strokeStyle = c; g.lineWidth = 1.4; g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
      disc(g, x, y, 6, '#fff'); disc(g, x, y, 4.5, c); if (ring !== '#fff') disc(g, x, y, 2.7, '#fff');
    }),
  pin: colour => canvas(44, 54, (g, x) => {
    shadow(g); g.beginPath(); g.arc(x, 21, 16, Math.PI * .83, Math.PI * .17); g.quadraticCurveTo(x + 11, 35, x, 50); g.quadraticCurveTo(x - 11, 35, x - 15 + .4, 28); g.closePath(); g.fillStyle = INK; g.fill();
    shadow(g, false); disc(g, x, 21, 9.5, '#fff'); disc(g, x, 21, 7.5, colour);
  }),
  sel: colour => canvas(40, 40, (g, x, y) => { ringed(g, x, y, 11, '#fff', INK, 3.5); disc(g, x, y, 8.5, colour); }),
  // Nearby shops: how many, and how they split between cheaper, typical and dearer
  mix: (n, ...parts) => {
    const size = n < 5 ? 34 : n < 12 ? 39 : n < 30 ? 45 : 52, w = n < 12 ? 4.5 : 5.5;
    return canvas(size + 7, size + 7, (g, x, y) => {
      const r = size / 2; ringed(g, x, y, r - w, '#fff', '#fff', w + 1.5);
      let a = -Math.PI / 2; const several = parts.filter(p => +p).length > 1, gap = several ? 1.6 / r : 0;
      parts.forEach((p, i) => { if (!+p) return; const b = a + p / n * 2 * Math.PI; g.beginPath(); g.arc(x, y, r - w / 2, a + gap / 2, Math.max(a + gap / 2 + .02, b - gap / 2)); g.strokeStyle = [COL.less, COL.mid, COL.more, NONE][i]; g.lineWidth = w; g.stroke(); a = b; });
      g.fillStyle = INK; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fontStretch = 'condensed'; g.font = `700 ${n < 12 ? 17 : 20}px "Mona Sans", "Arial Narrow", sans-serif`; g.fillText(n, x, y + 1);
    });
  },
};
export function paint(id) {
  const [kind, ...rest] = id.split('|');
  return ART[kind]?.(...rest) ?? null;
}

// A circle of r metres, as a polygon, so that it keeps its true size at every zoom
export function circle([lon, lat], r) {
  const k = Math.cos(lat * Math.PI / 180);
  return { type: 'Polygon', coordinates: [Array.from({ length: 73 }, (_, i) => { const a = i * Math.PI / 36; return [lon + r * Math.cos(a) / (111320 * k), lat + r * Math.sin(a) / 110574]; })] };
}
