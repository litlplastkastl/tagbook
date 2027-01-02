// The words of a highlight: leaves page headers and footers out of passages that run over a page, and lets people erase bits by hand.
// q.cuts lists the parts left out as [from, to] places in the document, so the document itself never changes.
import { h, fill, clean } from './util.js';
import { store } from './store.js';
import { dialog, check } from './ui.js';
import { L } from './i18n.js';

const seen = new WeakMap(), EDGE = 4;
// Lines that repeat at the top or bottom of several pages, and page numbers that go up with the pages.
export function running(doc) {
  if (doc?.kind !== 'pdf' || !doc.text || !(doc.pages?.length > 1)) return []; const old = seen.get(doc); if (old?.text === doc.text) return old.out;
  const edge = [], count = new Map(), mid = new Map();
  doc.pages.forEach((from, p) => {
    const to = doc.pages[p + 1] ?? doc.text.length, lines = []; for (let a = from; a < to;) { let b = doc.text.indexOf('\n', a); b = b < 0 || b >= to ? to : b + 1; if (doc.text.slice(a, b).trim()) lines.push([a, b]); a = b; }
    const keys = new Set(); lines.forEach(([a, b], i) => {
      const t = doc.text.slice(a, b).normalize('NFKC').toLowerCase(), nums = t.match(/\d+/g) || [], k = t.replace(/\d+/g, '#').replace(/[^\p{L}#]+/gu, ''), letters = k.replace(/#/g, '').length, key = letters >= 4 ? k : !letters && nums.length === 1 ? 'n' + (nums[0] - p) : ''; if (!key) return;
      if ((i < EDGE || i >= lines.length - EDGE) && !keys.has(key)) { edge.push([a, b, key]); keys.add(key); } else mid.set(key, (mid.get(key) || 0) + 1);
    }); for (const k of keys) count.set(k, (count.get(k) || 0) + 1);
  });
  const out = edge.filter(([, , k]) => count.get(k) > 1 && (k[0] === 'n' && /^n-?\d/.test(k) || (mid.get(k) || 0) * 2 <= count.get(k))).map(([a, b]) => [a, b]); seen.set(doc, { text: doc.text, out }); return out;
}
const word = /[\p{L}\p{N}]/u, kept = (q, cuts) => { const out = []; let a = q.start; for (const [s, e] of cuts || []) { if (s > a) out.push([a, s]); a = Math.max(a, e); } if (a < q.end) out.push([a, q.end]); return out; };
export const pieces = q => kept(q, q.cuts);
function autoCuts(doc, q) { const cuts = running(doc).filter(([a, b]) => b > q.start && a < q.end).map(([a, b]) => [Math.max(a, q.start), Math.min(b, q.end)]); return cuts.length && kept(q, cuts).some(([a, b]) => word.test(doc.text.slice(a, b))) ? cuts : []; }
export function textOf(doc, q) { // q.dots: show […] where words of the author were taken out, but not for page headers
  const r = running(doc), own = ([a, b]) => { let t = ''; for (let i = a; i < b; i++) if (!r.some(([x, y]) => i >= x && i < y)) t += doc.text[i]; return word.test(t); }, ps = pieces(q);
  return ps.map(([a, b], i) => (i && q.dots && own([ps[i - 1][1], a]) ? ' […] ' : '') + doc.text.slice(a, b)).join('');
}
export const fixable = (doc, q) => q.type === 'text' && !q.cuts && autoCuts(doc, q).length > 0;
export function tidy(doc, q) { if (fixable(doc, q)) { q.cuts = autoCuts(doc, q); q.text = textOf(doc, q); } return q; } // on a highlight that was never fixed

export async function fixDialog(doc, q) {
  const all = []; for (let i = q.start; i < q.end; i++) if (doc.text[i] !== '\r') all.push(i);
  const show = at => at.map(i => doc.text[i]).join(''), from = cuts => all.filter(i => !cuts.some(([a, b]) => i >= a && i < b)), known = new Map(); let at = from(q.cuts || []), val;
  const box = h('textarea', { rows: 9, 'aria-label': L`Text of the highlight`, spellcheck: 'false' }), out = h('blockquote', { class: 'fixed' }), dots = check(L`Put […] where I erase the author’s words`, !!q.dots, () => draw(), L`Good practice when you quote. Page headers never need it.`);
  const cuts = () => { const c = [], s = new Set(at); let a = null; for (let i = q.start; i <= q.end; i++) { const gone = i < q.end && !s.has(i) && doc.text[i] !== '\r'; if (gone && a === null) a = i; if (!gone && a !== null) { c.push([a, i]); a = null; } } return c; };
  const now = () => textOf(doc, { ...q, cuts: cuts(), dots: dots.input.checked }), draw = () => fill(out, clean(now())), set = x => { at = x; val = box.value = show(at); known.set(val, at); draw(); };
  box.addEventListener('beforeinput', e => { if (!/^(delete|history)/.test(e.inputType) || e.inputType === 'deleteByDrag') e.preventDefault(); }); // erasing only, so a quote can never say something the document does not
  box.addEventListener('input', () => {
    const v = box.value, gone = val.length - v.length; if (v === val) return; if (known.has(v)) { at = known.get(v); val = v; return draw(); }
    const end = box.selectionStart; let a = Math.min(end, v.length); if (gone > 0 && val.slice(0, a) + val.slice(a + gone) !== v) { a = 0; while (a < v.length && v[a] === val[a]) a++; }
    if (gone > 0 && val.slice(0, a) + val.slice(a + gone) === v) { at = [...at.slice(0, a), ...at.slice(a + gone)]; val = v; known.set(v, at); draw(); } else box.value = val;
  }); set(at);
  const auto = autoCuts(doc, q), r = await dialog({ title: L`Fix the highlighted text`, ok: L`Save`, wide: true, body: [h('p', {}, L`Erase what does not belong, such as a page header. You can only erase, so the quote stays true to the document. The document does not change.`), box,
    h('div', { class: 'row' }, auto.length > 0 && h('button', { class: 'btn', type: 'button', onclick: () => set(at.filter(i => !auto.some(([a, b]) => i >= a && i < b))) }, L`Take out page headers`), h('button', { class: 'btn quiet', type: 'button', onclick: () => set(all) }, L`Put everything back`)), dots, h('div', {}, h('span', { class: 'small' }, L`It will read:`), out)],
    check: () => word.test(now()) ? '' : L`Leave some text, or delete the highlight instead.`, read: () => ({ cuts: cuts(), dots: dots.input.checked, text: now() }) });
  if (r) store.edit(() => { const k = store.quote(q.id); if (k) Object.assign(k, r, { dots: r.dots || undefined }); }); return !!r;
}
