// Citations and reference lists. Pure functions, no page access.
// A source is what the person typed about a document: { type, authors, year, date, title, container, editors, volume, issue, pages, publisher, doi, isbn, url, accessed, firstPage, label }.
// A citation in the text is { q: highlight id, d: document id, p: page typed by hand, y: true when the author is already named in the sentence }.
import { clean, fmtTime } from './util.js';

export const STYLES = [['apa', 'APA 7'], ['mla', 'MLA 9'], ['chicago', 'Chicago, author and date'], ['notes', 'Chicago, footnotes'], ['vancouver', 'Vancouver'], ['wiki', 'Wikipedia']];
export const TYPES = [['', 'Not set yet'], ['article', 'Journal article'], ['book', 'Book'], ['chapter', 'Book chapter'], ['report', 'Report'], ['news', 'News article'], ['web', 'Web page'], ['own', 'My own material (interview, survey, notes)']];
// Quotes this long or longer stand on their own, without quotation marks.
export const BLOCK_WORDS = { apa: 40, mla: 50, chicago: 100, notes: 100, vancouver: 40, wiki: 40 };
const W = {
  en: { and: 'and', amp: '&', nd: 'n.d.', p: 'p.', pp: 'pp.', para: 'para.', in: 'In', eds: n => n > 1 ? '(Eds.)' : '(Ed.)', edby: 'edited by', ed: 'ed.', no: 'no.', acc: 'Accessed', cited: 'cited', from: 'Available from:', editor: n => n > 1 ? 'editors' : 'editor', refs: { apa: 'References', mla: 'Works Cited', chicago: 'References', notes: 'Bibliography', vancouver: 'References', wiki: 'References' }, notes: 'Notes', parag: 'paragraph', region: 'region' },
  es: { and: 'y', amp: 'y', nd: 's.f.', p: 'p.', pp: 'pp.', para: 'párr.', in: 'En', eds: n => n > 1 ? '(Eds.)' : '(Ed.)', edby: 'editado por', ed: 'ed.', no: 'n.º', acc: 'Consultado el', cited: 'citado', from: 'Disponible en:', editor: n => n > 1 ? 'editores' : 'editor', refs: { apa: 'Referencias', mla: 'Obras citadas', chicago: 'Referencias', notes: 'Bibliografía', vancouver: 'Referencias', wiki: 'Referencias' }, notes: 'Notas', parag: 'párrafo', region: 'región' },
};
export const words = l => W[l] || W.en;

/* ---------- names, dates, places ---------- */
// One author per line, "Last name, First name". A line without a comma is an organization.
export const people = s => (s || '').split(/\n|;/).map(clean).filter(Boolean).map(x => { const i = x.indexOf(','); return i < 0 ? { last: x, first: '', org: true } : { last: x.slice(0, i).trim(), first: x.slice(i + 1).trim() }; });
const initials = f => f.split(/\s+/).filter(Boolean).map(w => w.split('-').filter(Boolean).map(x => x[0].toUpperCase() + '.').join('-')).join(' ');
const full = a => a.first ? `${a.first} ${a.last}` : a.last;
const inv = a => a.first ? `${a.last}, ${a.first}` : a.last;
const list = (xs, and, comma = true) => xs.length < 2 ? xs.join('') : xs.length === 2 ? `${xs[0]} ${and} ${xs[1]}` : `${xs.slice(0, -1).join(', ')}${comma ? ',' : ''} ${and} ${xs.at(-1)}`;
export const yearOf = s => clean(s.year) || (s.date || '').slice(0, 4);
function when(iso, form, l) {
  const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(iso || ''); if (!m) return ''; const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])), n = +m[3], mon = f => d.toLocaleDateString(l === 'es' ? 'es-MX' : 'en-US', { month: f, timeZone: 'UTC' });
  if (form === 'md') return l === 'es' ? `${n} de ${mon('long')}` : `${mon('long')} ${n}`;
  if (form === 'vancouver') return `${m[1]} ${mon('short').replace('.', '')} ${n}`;
  if (l === 'es') return `${n} de ${mon('long')} de ${m[1]}`;
  if (form === 'mla') { const long = mon('long'); return `${n} ${long.length > 4 ? (long === 'September' ? 'Sept' : long.slice(0, 3)) + '.' : long} ${m[1]}`; }
  return `${mon('long')} ${n}, ${m[1]}`;
}
const range = (s, dash = '–') => clean(s).replace(/\s*[-–—]\s*/g, dash);
const doi = s => clean(s).replace(/^(https?:\/\/(dx\.)?doi\.org\/|doi:\s*)/i, '');
const link = s => doi(s.doi) ? 'https://doi.org/' + doi(s.doi) : clean(s.url);

const pageAt = (doc, at) => { let i = doc.pages.length - 1; while (i > 0 && doc.pages[i] > at) i--; return i + 1; };
// The printed number of a PDF's first page: typed by the person, or read from the page range when it fits the PDF exactly.
export function firstPage(doc) {
  const s = doc.source || {}, n = parseInt(s.firstPage, 10); if (n > 0) return { n, sure: true };
  const m = /^(\d+)\s*[-–—]\s*(\d+)$/.exec(clean(s.pages)); if (!m) return { n: 1, sure: !clean(s.pages) };
  let a = +m[1], b = +m[2]; if (b < a) b = +(m[1].slice(0, m[1].length - m[2].length) + m[2]);
  return b - a + 1 === doc.pages.length ? { n: a, sure: true } : { n: 1, sure: false };
}
// Where a passage is: { page } | { time } | { para } | {}
export function place(doc, q) {
  if (!doc || !q) return {};
  if (q.type === 'time') return { time: `${fmtTime(q.start)}–${fmtTime(q.end)}` };
  if (doc.kind === 'pdf' && doc.pages?.length) { const o = firstPage(doc).n - 1; if (q.type === 'area') return { page: String(q.page + o) }; const a = pageAt(doc, q.start) + o, b = pageAt(doc, Math.max(q.start, q.end - 1)) + o; return { page: a === b ? `${a}` : `${a}–${b}` }; }
  if (q.type !== 'text') return {};
  if (doc.cues) { const c = doc.cues.filter(c => c.s <= q.start).at(-1); if (c) return { time: fmtTime(c.t) }; }
  return { para: String(doc.text.slice(0, q.start).split('\n').filter(x => x.trim()).length + (q.start && doc.text[q.start - 1] !== '\n' ? 0 : 1)) };
}

/* ---------- the whole draft: who is cited, in what order ---------- */
export const isOwn = d => d?.source?.type === 'own';
export const isReady = d => { const s = d?.source; return !!s?.type && (s.type === 'own' || !!clean(s.title)); };
// What is still missing for a complete reference. Returns field names.
export function missing(d) {
  const s = d.source || {}; if (!s.type) return ['type']; if (s.type === 'own') return [];
  const need = { article: ['authors', 'year', 'title', 'container'], book: ['authors', 'year', 'title', 'publisher'], chapter: ['authors', 'year', 'title', 'container', 'publisher', 'pages'], report: ['authors', 'year', 'title'], news: ['year', 'title', 'container'], web: ['title', 'url'] }[s.type];
  return need.filter(k => k === 'year' ? !yearOf(s) : !clean(s[k]));
}
const authorsIn = (s, l, style) => {
  const a = people(s.authors), w = W[l]; if (!a.length) return '';
  if (a.length === 1) return a[0].last; if (a.length === 2) return `${a[0].last} ${style === 'apa' ? w.amp : w.and} ${a[1].last}`;
  return `${a[0].last} et al.`;
};
const short = t => { const x = clean(t).split(/[:.?!]/)[0].split(' '); return x.length > 5 ? x.slice(0, 4).join(' ') : x.join(' '); };
export function context(project, style, l, sections = project.sections || []) {
  const docs = new Map(project.docs.map(d => [d.id, d])), quotes = new Map(project.quotes.map(q => [q.id, q])), order = [];
  for (const s of sections) for (const b of s.blocks || []) for (const r of b.c) if (r.cite) { const d = docs.get(quotes.get(r.cite.q)?.docId || r.cite.d); if (d && !isOwn(d) && isReady(d) && !order.includes(d)) order.push(d); }
  const num = new Map(order.map((d, i) => [d.id, i + 1])), suffix = new Map(), twice = new Set(), same = new Map(), who = new Map();
  for (const d of order) { const s = d.source, a = authorsIn(s, l, style), k = `${people(s.authors).map(inv).join('|') || clean(s.title)}|${yearOf(s)}`.toLowerCase(); (same.get(k) || same.set(k, []).get(k)).push(d); if (a) (who.get(a) || who.set(a, []).get(a)).push(d); }
  for (const ds of same.values()) if (ds.length > 1) ds.sort((a, b) => a.source.title.localeCompare(b.source.title)).forEach((d, i) => suffix.set(d.id, String.fromCharCode(97 + i)));
  for (const ds of who.values()) if (ds.length > 1) ds.forEach(d => twice.add(d.id));
  return { project, style, l, w: W[l], docs, quotes, order, num, suffix, twice };
}
const yr = (d, cx) => { const y = yearOf(d.source), s = cx.suffix.get(d.id) || ''; return y ? y + s : cx.w.nd + (s && '-' + s); };

/* ---------- in the text ---------- */
function locator(c, d, cx) { // page, paragraph or time, written the way the style wants it
  const { style, w } = cx, typed = clean(c.p), at = typed ? /^[\divxlcIVXLC]+(\s*[-–—,]\s*[\divxlcIVXLC]+)*$/.test(typed) ? { page: range(typed) } : { text: typed } : place(d, cx.quotes.get(c.q));
  if (at.text) return at.text; if (at.time) return at.time;
  if (isOwn(d)) return at.page ? `${w.p} ${at.page}` : at.para ? `${w.parag} ${at.para}` : '';
  if (at.page) return style === 'apa' || style === 'vancouver' ? `${/[–,]/.test(at.page) ? w.pp : w.p} ${at.page}` : style === 'mla' ? at.page.replace(/–/g, '-') : at.page;
  return at.para && style === 'apa' ? `${w.para} ${at.para}` : ''; // other styles count paragraphs only when they are printed
}
export const docOf = (c, cx) => cx.docs.get(cx.quotes.get(c.q)?.docId || c.d);
// One citation without its parentheses. Titles of books are marked with \u0001 and \u0002, so they can be set in italics.
const shortTitle = s => bookish(s) ? `\u0001${short(s.title)}\u0002` : `“${short(s.title)}”`;
const bare = t => t.replace(/[\u0001\u0002]/g, ''), styled = t => t.split(/(\u0001[^\u0002]*\u0002)/).filter(Boolean).map(x => x[0] === '\u0001' ? { s: bare(x), i: true } : { s: x });
function inner(c, cx) {
  const d = docOf(c, cx); if (!d) return '?'; const s = d.source || {}, loc = locator(c, d, cx), j = (...x) => x.filter(Boolean).join(', ');
  if (isOwn(d)) return c.y ? loc : j(clean(s.label) || d.name, loc);
  if (!isReady(d)) return j(d.name, loc);
  const name = authorsIn(s, cx.l, cx.style) || shortTitle(s), named = authorsIn(s, cx.l, cx.style);
  switch (cx.style) {
    case 'apa': return c.y ? j(yr(d, cx), loc) : j(name, yr(d, cx), loc);
    case 'mla': { const t = named && cx.twice.has(d.id) ? shortTitle(s) : ''; return c.y ? [t, loc].filter(Boolean).join(' ') : [j(name, t), loc].filter(Boolean).join(' '); }
    case 'chicago': return c.y ? j(yr(d, cx), loc) : j(`${name} ${yr(d, cx)}`, loc);
    case 'vancouver': return j(String(cx.num.get(d.id) || '?'), loc);
    case 'notes': { const t = named ? shortTitle(s) : name; return (named ? name + ', ' : '') + (loc ? t.replace(/”$/, ',”').replace(/\u0002$/, '\u0002,') + ' ' + loc : t); }
    default: return `${name}${yearOf(s) ? ' ' + yearOf(s) : ''}${loc ? ': ' + loc : ''}`;
  }
}
// What the person sees in the writing space.
export const chipText = (c, cx) => { const t = bare(inner(c, cx)); return cx.style === 'notes' || cx.style === 'wiki' ? `[${t}]` : `(${t})`; };
export function inText(cs, cx) {
  const parts = cs.map(c => inner(c, cx)).filter(Boolean); if (!parts.length) return '';
  const plain = cx.style === 'vancouver' && parts.every(p => /^\d+$/.test(p)); return `(${parts.join(plain ? ',' : '; ')})`;
}

/* ---------- references: lists of { s: text, i: italic } ---------- */
const I = s => ({ s, i: true }), end = s => /[.?!]$/.test(s) ? s : s + '.', quoted = s => `“${end(s)}”`;
const flat = parts => parts.flat(Infinity).filter(x => x && x.s !== '').map(x => typeof x === 'string' ? { s: x } : x);
const dot = (i, t) => i ? [I(t), /[.?!]$/.test(t) ? '' : '.'] : end(t);

function bookish(s) { return s.type === 'book' || s.type === 'report'; }
export function reference(d, cx) {
  const s = Object.fromEntries(Object.entries(d.source).map(([k, v]) => [k, typeof v === 'string' && !['authors', 'editors'].includes(k) ? clean(v) : v])), { w, l, style } = cx, a = people(s.authors), eds = people(s.editors), y = yr(d, cx), url = link(s), box = s.container, pub = s.publisher;
  const site = box && box !== a.map(full).join() ? box : '';
  if (style === 'apa') {
    const nm = a.map(x => x.first ? `${x.last}, ${initials(x.first)}` : x.last), c = l === 'en', join = xs => xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')}${c ? ',' : ''} ${w.amp} ${xs.at(-1)}`;
    const who = nm.length > 20 ? `${nm.slice(0, 19).join(', ')}, . . . ${nm.at(-1)}` : join(nm), date = s.date && (s.type === 'news' || s.type === 'web') ? l === 'es' ? `(${when(s.date, 'md', l)} de ${y})` : `(${y}, ${when(s.date, 'md', l)})` : `(${y})`;
    const ital = bookish(s) || s.type === 'web', title = dot(ital, s.title), head = who ? [end(who), ' ', date, '. ', title] : [title, ' ', date, '.'], tail = url ? ' ' + url : '';
    if (s.type === 'article') return flat([head, box && [' ', I(box), s.volume && [', ', I(s.volume)], s.issue && `${s.volume ? '' : ', '}(${s.issue})`, s.pages && `, ${range(s.pages)}`, '.'], tail]);
    if (s.type === 'chapter') { const e = eds.map(x => x.first ? `${initials(x.first)} ${x.last}` : x.last); return flat([head, ` ${w.in} `, e.length > 0 && `${e.length > 2 && c ? `${e.slice(0, -1).join(', ')}, ${w.amp} ${e.at(-1)}` : list(e, w.amp, c)} ${w.eds(e.length)}, `, I(box || ''), s.pages && ` (${/[-–,]/.test(s.pages) ? w.pp : w.p} ${range(s.pages)})`, '.', pub && ' ' + end(pub), tail]); }
    if (s.type === 'news') return flat([head, box && [' ', dot(true, box)], tail]);
    const by = s.type === 'web' ? site : pub; return flat([head, by && by !== a.map(full).join() && ' ' + end(by), tail]);
  }
  if (style === 'mla') {
    const who = !a.length ? '' : a.length === 1 ? inv(a[0]) : a.length === 2 ? `${inv(a[0])}${l === 'en' ? ',' : ''} ${w.and} ${full(a[1])}` : `${inv(a[0])}, et al`, head = who && end(who) + ' ', r = range(s.pages || '', '-'), pg = r && `${/[-,]/.test(r) ? w.pp : w.p} ${r}`, yy = yearOf(s);
    const line = xs => { const k = xs.filter(Boolean); return k.flatMap((x, i) => i ? [', ', x] : [x]); }, date = when(s.date, 'mla', l) || yy, seen = s.accessed && !doi(s.doi) ? ` ${w.acc} ${when(s.accessed, 'mla', l)}.` : '';
    if (bookish(s)) return flat([head, dot(true, s.title), ' ', line([pub !== a.map(full).join() && pub, yy, url]), (pub || yy || url) && '.']);
    if (s.type === 'chapter') return flat([head, quoted(s.title), ' ', line([box && I(box), eds.length > 0 && `${w.edby} ${list(eds.map(full), w.and, l === 'en')}`, pub, yy, pg, url]), '.']);
    return flat([head, quoted(s.title), ' ', line([box && I(box), s.volume && `vol. ${s.volume}`, s.issue && `${w.no} ${s.issue}`, date, pg, url]), '.', s.type === 'web' || s.type === 'news' ? seen : '']);
  }
  if (style === 'chicago' || style === 'notes') {
    const k = a.length > 6 ? a.slice(0, 3) : a, nm = k.map((x, i) => i ? full(x) : inv(x)), who = a.length > 6 ? `${nm.join(', ')}, et al` : nm.length > 1 ? `${nm.slice(0, -1).join(', ')}${l === 'en' || nm.length > 2 && l === 'en' ? ',' : ''} ${w.and} ${nm.at(-1)}` : nm.join(''), ad = style === 'chicago', yy = yearOf(s), date = when(s.date, '', l) || yy, book = bookish(s);
    const title = book ? dot(true, s.title) : quoted(s.title), head = who ? [end(who), ad && ` ${end(y)}`, ' ', title] : ad ? [title, ` ${end(y)}`] : [title], tail = url ? ` ${url}.` : '', edb = eds.length > 0 && `, ${w.edby} ${list(eds.map(full), w.and, l === 'en')}`;
    if (book) return flat([head, pub ? ` ${pub}${!ad && yy ? ', ' + yy : ''}.` : !ad && yy && ` ${yy}.`, tail]);
    if (s.type === 'chapter') return flat([head, ` ${w.in} `, I(box || ''), edb, '.', pub ? ` ${pub}${!ad && yy ? ', ' + yy : ''}.` : !ad && yy && ` ${yy}.`, tail]);
    if (s.type === 'article') return flat([head, box && [' ', I(box), s.volume && ` ${s.volume}`, ad ? s.issue && ` (${s.issue})` : [s.issue && `, ${w.no} ${s.issue}`, yy && ` (${yy})`], s.pages && `: ${range(s.pages)}`, '.'], tail]);
    return flat([head, box && [' ', s.type === 'news' ? I(box) : site || box, date && (!ad || s.date) ? `, ${date}` : '', '.'], !box && !ad && date && ` ${date}.`, tail]);
  }
  // Vancouver
  const nm = xs => xs.map(x => x.first ? `${x.last} ${initials(x.first).replace(/[.\s-]/g, '')}` : x.last), names = nm(a), who = names.length > 6 ? names.slice(0, 6).join(', ') + ', et al' : names.join(', '), r = range(s.pages || '', '-'), yy = yearOf(s), head = who ? end(who) + ' ' : '', tail = doi(s.doi) ? ` doi:${doi(s.doi)}` : s.url ? ` ${w.from} ${s.url}` : '', net = !doi(s.doi) && s.url;
  if (s.type === 'article') return flat([head, end(s.title), box && ` ${end(box)}`, yy && ` ${yy}${s.volume || s.issue || r ? ';' : ''}`, s.volume, s.issue && `(${s.issue})`, r && `:${r}`, '.', tail]);
  if (s.type === 'chapter') return flat([head, end(s.title), ` ${w.in}: `, eds.length > 0 && `${nm(eds).join(', ')}, ${w.editor(eds.length)}. `, box && end(box), pub && ` ${pub}${yy ? '; ' : ''}`, !pub && ' ', yy, '.', r && ` p. ${r}.`, tail]);
  const by = bookish(s) ? pub : box; return flat([head, net ? `${s.title} [Internet].` : end(s.title), by && ` ${by}${yy ? ';' : ''}`, yy && ` ${when(s.date, 'vancouver', l) || yy}`, net && s.accessed && ` [${w.cited} ${when(s.accessed, 'vancouver', l)}]`, '.', tail]);
}
// Chicago footnote: complete the first time, short afterwards.
export function note(c, cx, seen) {
  const d = docOf(c, cx); if (!d || isOwn(d) || !isReady(d) || seen.has(d.id)) return styled(inner({ ...c, y: false }, cx)); seen.add(d.id);
  const { w, l } = cx, s = d.source, t = clean(s.title), a = people(s.authors), who = a.length > 2 ? `${full(a[0])} et al.` : list(a.map(full), w.and), at = locator(c, d, cx), yy = yearOf(s), url = link(s), box = clean(s.container), pub = clean(s.publisher), eds = people(s.editors), head = who ? who + ', ' : '', imp = pub || yy ? ` (${[pub, yy].filter(Boolean).join(', ')})` : '';
  const q = /[?!]$/.test(t) ? `“${t}” ` : `“${t},” `;
  if (bookish(s)) return flat([head, I(t), imp, at && `, ${at}`, url && `, ${url}`]);
  if (s.type === 'chapter') return flat([head, q, `${w.in.toLowerCase()} `, I(box), eds.length > 0 && `, ${w.ed} ${list(eds.map(full), w.and, l === 'en')}`, imp, at && `, ${at}`, url && `, ${url}`]);
  if (s.type === 'article') return flat([head, q, I(box), clean(s.volume) && ` ${clean(s.volume)}`, clean(s.issue) && `, ${w.no} ${clean(s.issue)}`, yy && ` (${yy})`, at ? `: ${at}` : clean(s.pages) && `: ${range(s.pages)}`, url && `, ${url}`]);
  return flat([head, q, s.type === 'news' ? I(box) : box, (when(s.date, '', l) || yy) && `${box ? ', ' : ''}${when(s.date, '', l) || yy}`, at && `, ${at}`, url && `, ${url}`]);
}
export const runsText = rs => rs.map(r => r.s).join('');
export function references(docs, cx) {
  const key = d => `${people(d.source.authors).map(inv).join(' ') || clean(d.source.title)} ${yr(d, cx)} ${clean(d.source.title)}`.replace(/^[^\p{L}\p{N}]+/u, '');
  const ds = [...docs]; cx.style === 'vancouver' ? ds.sort((a, b) => cx.num.get(a.id) - cx.num.get(b.id)) : ds.sort((a, b) => key(a).localeCompare(key(b), cx.l, { sensitivity: 'base' }));
  return ds.map(d => cx.style === 'vancouver' ? [{ s: `${cx.num.get(d.id)}. ` }, ...reference(d, cx)] : reference(d, cx));
}

/* ---------- the draft, ready to leave Tagbook ---------- */
const nblocks = s => (s.blocks || []).map(b => ({ q: b.q, c: b.c.filter(r => r.cite || r.s) })).filter(b => b.c.some(r => r.cite || r.s.trim()));
// Groups citations that touch. In notes and wikitext the mark goes after the punctuation and without a space.
function pieces(c, after) {
  const out = []; for (const r of c) { const last = out.at(-1), prev = out.at(-2); if (r.cite) { if (last?.cites) last.cites.push(r.cite); else if (prev?.cites && last && !last.s.trim()) { out.pop(); prev.cites.push(r.cite); } else out.push({ cites: [r.cite] }); } else out.push({ ...r }); }
  if (after) for (let i = 0; i < out.length; i++) if (out[i].cites && (after === true || out[i].cites.every(after))) {
    const p = out[i - 1], n = out[i + 1]; if (p?.s) p.s = p.s.replace(/\s+$/, ''); const m = n?.s && /^\s*([.,;:!?]+)/.exec(n.s);
    if (m) { n.s = n.s.slice(m[0].length); if (p?.s != null) { const q = /[.,;:!?]$/.test(p.s) ? '' : m[1]; p.s += q; } else { out.splice(i, 0, { s: m[1] }); i++; } }
  }
  return out.filter(r => r.cites || r.s);
}
export function build(project, sections, style, l) { // -> { blocks: [{ h, text } | { q, c: runs }], notes, refs, title }
  const cx = context(project, style, l), blocks = [], notes = [], seen = new Set(), used = new Set();
  for (const s of sections) {
    blocks.push({ h: s.level || 1, text: s.title });
    for (const b of nblocks(s)) blocks.push({ q: b.q, c: pieces(b.c, style === 'notes' && (c => { const d = docOf(c, cx); return d && !isOwn(d); })).flatMap(r => {
      if (!r.cites) return [r]; for (const c of r.cites) { const d = docOf(c, cx); if (d && !isOwn(d) && isReady(d)) used.add(d); }
      if (style !== 'notes') return styled(inText(r.cites, cx));
      const own = r.cites.filter(c => { const d = docOf(c, cx); return !d || isOwn(d); }), pub = r.cites.filter(c => !own.includes(c)), out = [];
      if (own.length) out.push(...styled(inText(own, cx))); if (pub.length) { const rs = pub.flatMap((c, i) => [...(i ? [{ s: '; ' }] : []), ...note(c, cx, seen)]); const t = runsText(rs); notes.push(/[.?!]$/.test(t) ? rs : [...rs, { s: '.' }]); out.push({ note: notes.length }); } return out;
    }) });
  }
  return { blocks, notes, refs: references(used, cx), heading: cx.w.refs[style], notesHeading: cx.w.notes };
}

/* ---------- Wikipedia ---------- */
const ESC = s => s.replace(/&(?=#?\w+;)/g, '&amp;').replace(/</g, '&lt;').replace(/\{\{/g, '&#123;&#123;').replace(/\}\}/g, '&#125;&#125;').replace(/~~~/g, '&#126;&#126;&#126;').replace(/''/g, '&#39;&#39;');
const val = s => ESC(clean(s)).replace(/\|/g, '{{!}}');
export function wikiTemplate(d, l) {
  const s = d.source, es = l === 'es', f = [], put = (k, v) => { if (clean(v)) f.push(`|${k}=${val(v)}`); };
  const name = { article: ['cite journal', 'cita publicación'], book: ['cite book', 'cita libro'], chapter: ['cite book', 'cita libro'], report: ['cite report', clean(s.url) ? 'cita web' : 'cita libro'], news: ['cite news', 'cita noticia'], web: ['cite web', 'cita web'] }[s.type][es ? 1 : 0];
  people(s.authors).forEach((a, i) => { if (a.org) put((es ? 'autor' : 'author') + (i + 1), a.last); else { put((es ? 'apellidos' : 'last') + (i + 1), a.last); put((es ? 'nombre' : 'first') + (i + 1), a.first); } });
  put(es ? 'fecha' : 'date', s.date || s.year);
  if (s.type === 'chapter') { put(es ? 'capítulo' : 'chapter', s.title); people(s.editors).forEach((a, i) => { if (es) put(`editor${i + 1}`, inv(a)); else { put(`editor-last${i + 1}`, a.last); put(`editor-first${i + 1}`, a.first); } }); put(es ? 'título' : 'title', s.container); } else put(es ? 'título' : 'title', s.title);
  if (s.type === 'article') { put(es ? 'publicación' : 'journal', s.container); put(es ? 'volumen' : 'volume', s.volume); put(es ? 'número' : 'issue', s.issue); }
  if (s.type === 'news') put(es ? 'periódico' : 'newspaper', s.container); if (s.type === 'web') put(es ? 'sitioweb' : 'website', s.container);
  if (['book', 'chapter', 'report'].includes(s.type)) { put(es ? 'editorial' : 'publisher', s.publisher); put('isbn', s.isbn); }
  if (['article', 'chapter'].includes(s.type) && clean(s.pages)) { const many = /[-–—,]/.test(s.pages); put(es ? many ? 'páginas' : 'página' : many ? 'pages' : 'page', range(s.pages)); }
  put('doi', doi(s.doi)); put('url', s.url); if (clean(s.url)) put(es ? 'fechaacceso' : 'access-date', s.accessed); return `{{${name} ${f.join(' ')}}}`;
}
export function wikitext(project, sections, l) {
  const cx = context(project, 'wiki', l), names = new Map(), done = new Set(), out = [], es = l === 'es'; let any = false;
  const nameOf = d => { if (!names.has(d.id)) { const a = people(d.source.authors)[0]?.last || short(d.source.title), base = (a + yearOf(d.source)).replace(/[^\p{L}\p{N}]/gu, '') || 'ref'; let n = /^\d/.test(base) ? 'ref' + base : base, k = 2; const b0 = n; while ([...names.values()].includes(n)) n = `${b0}-${k++}`; names.set(d.id, n); } return names.get(d.id); };
  const ref = c => { const d = docOf(c, cx); if (!d || isOwn(d) || !isReady(d)) return es ? '{{cita requerida}}' : '{{citation needed}}'; any = true; const n = nameOf(d), at = place(d, cx.quotes.get(c.q)), p = clean(c.p) || at.page || ''; const r = done.has(d.id) ? `<ref name="${n}" />` : `<ref name="${n}">${wikiTemplate(d, l)}</ref>`; done.add(d.id); return r + (p ? `{{rp|${val(range(p))}}}` : ''); };
  const mark = r => { let t = ESC(r.s).replace(/\n/g, '<br />'); if (r.w && t.trim()) t = t.replace(/^(\s*)([\s\S]*?)(\s*)$/, '$1[[$2]]$3'); const m = r.b && r.i ? "'''''" : r.b ? "'''" : r.i ? "''" : ''; return m && t.trim() ? t.replace(/^(\s*)([\s\S]*?)(\s*)$/, `$1${m}$2${m}$3`) : t; };
  sections.forEach((s, i) => {
    if (!(i === 0 && isLead(s))) { const e = '='.repeat((s.level || 1) + 1); out.push(`${e} ${ESC(clean(s.title))} ${e}`); }
    for (const b of nblocks(s)) { const ps = pieces(b.c, true); if (b.q) { const body = ps.filter(r => !r.cites).map(mark).join('').trim(), refs = ps.filter(r => r.cites).flatMap(r => r.cites).map(ref).join(''); out.push(`{{${es ? 'cita' : 'blockquote'}|1=${body}${refs}}}`); } else out.push(ps.map(r => r.cites ? r.cites.map(ref).join('') : mark(r)).join('').trim().replace(/^([*#:;=])/, '<nowiki/>$1')); }
  });
  if (any) out.push(`== ${cx.w.refs.wiki} ==`, es ? '{{listaref}}' : '{{reflist}}'); return out.join('\n\n');
}
export const isLead = s => /^(lead|intro|introduction|introducción|introduccion|entradilla)$/i.test(clean(s.title));

/* ---------- things to look at before copying ---------- */
export function problems(project, sections, style, l) { // -> [{ k: kind, d: document, s: section, n, text }]
  const cx = context(project, style, l), out = [], seen = new Set(), once = (k, x, more) => { const id = k + (x?.id || ''); if (!seen.has(id)) { seen.add(id); out.push({ k, ...more }); } };
  for (const s of sections) for (const b of nblocks(s)) {
    const text = clean(b.c.map(r => r.s || '').join('')), n = text.split(' ').length, cites = b.c.filter(r => r.cite).map(r => r.cite);
    for (const c of cites) {
      const d = docOf(c, cx); if (!d) { once('gone', s, { s }); continue; } if (!d.source?.type) { once('unset', d, { d }); continue; }
      if (isOwn(d)) { if (style === 'wiki') once('own', d, { d }); continue; }
      const m = missing(d); if (m.length) once('missing', d, { d, fields: m }); if (d.kind === 'pdf' && !c.p && !firstPage(d).sure) once('pages', d, { d });
    }
    if (style === 'wiki') { if (!cites.length && text) out.push({ k: 'nocite', s, text: text.slice(0, 70) }); if (b.q && n > BLOCK_WORDS.wiki) out.push({ k: 'long', s, n, text: text.slice(0, 70) }); }
  }
  return out;
}
