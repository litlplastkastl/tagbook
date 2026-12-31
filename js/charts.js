import { h } from './util.js';
import { L, locale } from './i18n.js';
const NS = 'http://www.w3.org/2000/svg', INK = '#191919', MUTED = '#666666', BLUE = '#257de0', FONT = 'system-ui, "Segoe UI", sans-serif';
const s = (n, a, ...k) => { const e = document.createElementNS(NS, n); for (const [x, y] of Object.entries(a)) e.setAttribute(x, y); e.append(...k); return e; };
const cx = document.createElement('canvas').getContext('2d');
const width = t => { cx.font = `12px ${FONT}`; return cx.measureText(t).width; };
const cut = (t, w) => { if (width(t) <= w) return t; while (t && width(t + '…') > w) t = t.slice(0, -1); return t + '…'; };

// Horizontal bars, one hue, value at the tip. rows: [{ label, value, tip }]
export function bars(rows, { w = 680, fmt = v => v.toLocaleString(locale()), name = L`Bar chart` } = {}) {
  const labelW = Math.min(230, Math.max(40, ...rows.map(r => width(r.label))) + 4), row = 26, x0 = labelW + 10, max = Math.max(...rows.map(r => r.value), 1e-9), room = w - x0 - 56;
  const svg = s('svg', { viewBox: `0 0 ${w} ${rows.length * row + 4}`, width: w, height: rows.length * row + 4, role: 'img', 'aria-label': name, 'font-family': FONT, 'font-size': 12, class: 'bars' });
  rows.forEach((r, i) => {
    const y = i * row + 2, len = Math.max(r.value ? 2 : 0, r.value / max * room), q = Math.min(4, len);
    const g = s('g', { 'data-tip': r.tip || `${r.label}: ${fmt(r.value)}` });
    g.append(s('rect', { x: 0, y, width: w, height: row, fill: 'transparent' }), s('text', { x: labelW, y: y + 17, 'text-anchor': 'end', fill: INK }, cut(r.label, labelW)));
    if (len) g.append(s('path', { d: `M${x0} ${y + 4}h${len - q}a${q} ${q} 0 0 1 ${q} ${q}v${18 - 2 * q}a${q} ${q} 0 0 1 ${-q} ${q}h${q - len}z`, fill: BLUE }));
    g.append(s('text', { x: x0 + len + 6, y: y + 17, fill: MUTED }, fmt(r.value))); svg.append(g);
  });
  svg.append(s('line', { x1: x0, x2: x0, y1: 0, y2: rows.length * row + 4, stroke: '#c2c2c2' }));
  return svg;
}
export async function toPng(svg, scale = 2) {
  const w = +svg.getAttribute('width'), ht = +svg.getAttribute('height'), img = new Image(), copy = svg.cloneNode(true); copy.setAttribute('xmlns', NS);
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(copy)); await img.decode();
  const c = h('canvas'); c.width = w * scale; c.height = ht * scale; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
  return { blob: await new Promise(ok => c.toBlob(ok, 'image/png')), w, h: ht };
}
// Light-to-dark blue for table cells; text turns white on the dark steps.
const RAMP = ['#e5f0fe', '#cce3fd', '#b6d5f8', '#9dc8f7', '#84b9f3', '#6aabf1', '#2370cd', '#1757ac'];
export const heat = f => { if (!(f > 0)) return {}; const i = Math.min(RAMP.length - 1, Math.floor(f * RAMP.length)); return { background: RAMP[i], color: i > 5 ? '#fff' : INK }; };
let tip;
export function initTips() {
  tip = h('div', { class: 'tip', hidden: true }); document.body.append(tip);
  document.addEventListener('mousemove', e => {
    const t = e.target.closest?.('[data-tip]'); tip.hidden = !t; if (!t) return;
    tip.textContent = t.dataset.tip; tip.style.left = Math.min(innerWidth - tip.offsetWidth - 8, e.clientX + 14) + 'px'; tip.style.top = Math.min(innerHeight - tip.offsetHeight - 8, e.clientY + 16) + 'px';
  });
}
