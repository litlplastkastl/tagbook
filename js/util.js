// Small helpers shared by every module.
import { L, noun, locale } from './i18n.js';
export const uid = (p = '') => p + crypto.randomUUID().replace(/-/g, '').slice(0, 12);

export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') {
      for (const [n, x] of Object.entries(v)) n.startsWith('--') ? el.style.setProperty(n, x) : (el.style[n] = x);
    } else if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k in el && !['list', 'form', 'role'].includes(k) && typeof v !== 'string') el[k] = v;
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  add(el, kids);
  return el;
}
export function add(el, kids) {
  for (const k of [kids].flat(Infinity)) if (k != null && k !== false) el.append(k instanceof Node ? k : String(k));
  return el;
}
export const fill = (el, ...kids) => { el.replaceChildren(); return add(el, kids); };

export const clean = s => (s || '').replace(/\s+/g, ' ').trim();
export const plural = (n, one, many = one + 's') => `${n.toLocaleString(locale())} ${noun(n, one, many)}`;
export const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
export const cmp = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });

export function fmtTime(t) {
  if (t == null || isNaN(t)) return '';
  const s = Math.floor(t), hh = Math.floor(s / 3600), mm = Math.floor(s / 60) % 60, ss = String(s % 60).padStart(2, '0');
  return hh ? `${hh}:${String(mm).padStart(2, '0')}:${ss}` : `${mm}:${ss}`;
}

// Fast non-cryptographic hash, used only to recognise the same document in two copies of a project.
export function hash(str) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

export const safeName = s => (s || 'file').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/[. ]+$/, '').slice(0, 120) || 'file';

export function download(blob, name) {
  const a = h('a', { href: URL.createObjectURL(blob), download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

// A browser never retries a module that failed once, so a dropped connection gets a fresh address.
export async function loadModule(url) {
  for (let i = 0; ; i++) {
    try { return await import(i ? `${url}?retry=${Date.now()}` : url); }
    catch (e) { if (i >= 2) { console.error(e); throw Object.assign(new Error(L`Could not load part of the program. Check your connection and try again.`), { load: true }); } await new Promise(r => setTimeout(r, 400)); }
  }
}
const scripts = {};
export const loadScript = src => scripts[src] ||= new Promise((ok, no) => {
  const s = h('script', { src }); s.onload = ok;
  s.onerror = () => { delete scripts[src]; no(new Error(L`Could not load part of the program. Check your connection and try again.`)); };
  document.head.append(s);
});

export function pickFiles({ accept, multiple } = {}) {
  return new Promise(ok => {
    const i = h('input', { type: 'file', accept, multiple: !!multiple, style: { display: 'none' } });
    i.onchange = () => { ok([...i.files]); i.remove(); };
    i.oncancel = () => { ok([]); i.remove(); };
    document.body.append(i); i.click();
  });
}

// Finds `needle` in `text`, tolerating different whitespace, quote marks and dashes. Returns [start,end] or null.
export function locate(text, needle, from = 0) {
  const n = clean(needle); if (!n) return null;
  const src = n.split(' ').map(w => [...w].map(c =>
    /['‘’]/.test(c) ? "['‘’]" : /["“”]/.test(c) ? '["“”]' : /[-–—]/.test(c) ? '[-–—]' : c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('')).join('\\s+');
  const re = new RegExp(src, 'giu'); re.lastIndex = from;
  const m = re.exec(text);
  return m ? [m.index, m.index + m[0].length] : null;
}
