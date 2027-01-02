// Tagbook Web Clipper: web pages into a project. A button in the bookmarks bar reads the page the person is looking at, in their own browser,
// and opens Tagbook with its text after the # in the address. That part of an address is never sent over the internet.
import { h, fill, clean, uid, locate, hash } from './util.js';
import { store } from './store.js';
import { toast, guard, dialog, field, check, select, busy } from './ui.js';
import { sections, putIn } from './write.js';
import { webText } from './importers.js';
import { L } from './i18n.js';

// Runs inside other people's pages, so it must not use anything from this file.
function grab(home, key, notes) {
  const D = document, drop = 'script,style,noscript,template,svg,canvas,iframe,object,nav,footer,aside,form,button,select,textarea,dialog,[role=navigation],[role=banner],[role=complementary],[role=search],[hidden],[aria-hidden=true],.mw-editsection,sup.reference,.navbox,.noprint,.toc,#toc';
  if (/pdf/.test(D.contentType)) return alert(notes[0]);
  const read = (root, live) => {
    let out = ''; const block = /^(P|DIV|LI|UL|OL|DL|DT|DD|H[1-6]|TR|TABLE|BLOCKQUOTE|SECTION|ARTICLE|MAIN|HEADER|FIGURE|FIGCAPTION|PRE|HR|DETAILS|SUMMARY)$/;
    const walk = n => {
      if (n.nodeType === 3) { out += n.data.replace(/\s+/g, ' '); return; }
      if (n.nodeType === 1) { if (n.matches(drop)) return; if (live) { const s = getComputedStyle(n); if (s.display === 'none' || s.visibility === 'hidden') return; } if (n.tagName === 'BR') { out += '\n'; return; } }
      const b = block.test(n.tagName || ''); if (b) out += '\n'; if (/^T[DH]$/.test(n.tagName)) out += ' '; for (const k of n.childNodes) walk(k); if (b) out += '\n';
    };
    walk(root); return out.split('\n').map(x => x.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
  };
  const words = e => [...e.querySelectorAll('p')].reduce((n, p) => n + (p.closest(drop) ? 0 : p.textContent.length), 0), all = words(D.body), sel = getSelection(), range = sel.rangeCount && !sel.isCollapsed ? sel.getRangeAt(0) : null;
  let box = [...D.querySelectorAll('article,main,[role=main],[itemprop=articleBody],#mw-content-text')].filter(e => all && words(e) >= all * .6).sort((a, b) => a.textContent.length - b.textContent.length)[0] || D.body;
  if (range && !box.contains(range.commonAncestorContainer)) box = D.body;
  const meta = (...ns) => { for (const n of ns) { const v = [...D.querySelectorAll('meta')].filter(m => (m.name || m.getAttribute('property') || '').toLowerCase() === n).map(m => m.content.trim()).filter(Boolean); if (v.length) return v; } return []; };
  let ld = {}; const look = x => { if (Array.isArray(x)) x.forEach(look); else if (x && typeof x === 'object') { if (/Article|Report|BlogPosting/.test([x['@type']].flat().join()) && !ld['@type']) ld = x; else look(x['@graph']); } };
  for (const s of D.querySelectorAll('script[type="application/ld+json"]')) try { look(JSON.parse(s.textContent)); } catch (e) { /* not readable */ }
  const str = x => typeof x === 'string' ? x : '', who = [ld.author].flat().filter(Boolean).map(a => ({ n: str(a.name) || str(a), o: /Organi/.test(a['@type']) }));
  const d = { v: 1, k: key, u: location.href.split('#')[0], h: D.documentElement.lang, t: meta('citation_title')[0] || str(ld.headline) || meta('og:title')[0] || D.title, s: meta('og:site_name')[0] || str(ld.publisher && ld.publisher.name) || location.hostname.replace(/^www\./, ''), c: meta('citation_author'), a: who, m: meta('author', 'article:author', 'dc.creator'), d: meta('citation_publication_date', 'citation_date', 'article:published_time')[0] || str(ld.datePublished), e: str(ld.dateModified), n: /News/.test([ld['@type']].flat().join()), j: meta('citation_journal_title')[0], l: meta('citation_volume')[0], i: meta('citation_issue')[0], f: meta('citation_firstpage')[0], g: meta('citation_lastpage')[0], o: meta('citation_doi')[0], paid: ld.isAccessibleForFree === false || /^false$/i.test(ld.isAccessibleForFree) ? 1 : 0, r: (D.querySelector('link[rel~=license],a[rel~=license]') || {}).href || '', q: range ? read(range.cloneContents()) : '', x: read(box, true) };
  if (!d.x) return alert(notes[1]);
  const pack = () => encodeURIComponent(JSON.stringify(d).replace(/[\ud800-\udbff](?![\udc00-\udfff])|(^|[^\ud800-\udbff])[\udc00-\udfff]/g, '$1')); let p = pack();
  while (p.length > 1800000) { d.x = d.x.slice(0, d.x.length * .8 | 0); d.cut = 1; p = pack(); }
  if (!open(home + '#clip=' + p, '_blank')) alert(notes[2]);
}

const token = () => { try { return localStorage.tagbookClipKey ||= uid('k'); } catch { return ''; } };
export const bookmarklet = () => 'javascript:' + encodeURIComponent(`void(${grab})(${[new URL('./', location.href).href, token(), [L`PDFs cannot be sent this way. Download the PDF and add it to Tagbook.`, L`Tagbook found no text on this page.`, L`The browser blocked Tagbook from opening. Allow pop-ups for this site and try again.`]].map(x => JSON.stringify(x)).join(',')})`);

/* ---------- what arrives ---------- */
const s = (x, n = 500) => clean(typeof x === 'string' ? x : '').slice(0, n), web = u => { try { const x = new URL(u); if (!/^https?:$/.test(x.protocol)) return ''; for (const k of [...x.searchParams.keys()]) if (/^(utm_|fbclid|gclid)/.test(k)) x.searchParams.delete(k); x.hash = ''; return x.href; } catch { return ''; } };
const day = x => { const m = /^(\d{4})(?:[-/](\d{1,2})(?:[-/](\d{1,2}))?)?/.exec(s(x)); return m ? { year: m[1], date: m[3] ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : '' } : {}; };
const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
const ORG = /organi[zs]ation|organización|clinic|clínica|staff|universi|news|noticias|press|prensa|editor|redacci|agenc|minist|institut|cent(er|re|ro)\b|team|equipo|gob|gov|health|salud|association|asociación|foundation|fundación/i;
function person(n, es, sure) { // "Ana Rivera" → "Rivera, Ana". A name without a comma counts as an organization.
  n = s(n, 120).replace(/^(by|por)\s+/i, ''); const w = n.split(' '); if (!n || /^https?:/.test(n)) return ''; if (n.includes(',') || ORG.test(n) || w.length < 2 || w.length > 4 || !sure && w.length > 2) return n;
  const k = es && w.length > 2 ? 2 : 1; return `${w.slice(-k).join(' ')}, ${w.slice(0, -k).join(' ')}`;
}
export function toDoc(c) { // what the page says about itself becomes the source details
  const url = web(c.u), es = /^es/i.test(c.h || ''), wiki = /(^|\.)wikipedia\.org$/.test(url && new URL(url).hostname), site = wiki ? 'Wikipedia' : s(c.s, 200), list = x => Array.isArray(x) ? x.slice(0, 50) : [];
  let title = s(c.t, 400) || url; for (const e of [' - ', ' | ', ' – ', ' — ']) if (site && title.toLowerCase().endsWith((e + site).toLowerCase())) title = title.slice(0, -(e + site).length);
  if (wiki) title = title.replace(/ [-–—] Wikipedia.*$/i, '');
  const cited = list(c.c).map(n => person(n, es, true)), ld = list(c.a).map(a => a?.o ? s(a.n, 120) : person(a?.n, es, true)), plain = list(c.m).flatMap(n => s(n).split(/\s+(?:and|y|&)\s+/)).map(n => person(n, es));
  const authors = wiki ? [] : [cited, ld, plain].map(x => [...new Set(x.filter(n => n && n.toLowerCase() !== site.toLowerCase()))]).find(x => x.length) || [], journal = s(c.j, 300);
  const src = { type: journal ? 'article' : c.n ? 'news' : 'web', authors: authors.join('\n'), ...day(wiki ? c.e : c.d), title, container: journal || site, volume: s(c.l, 40), issue: s(c.i, 40), pages: [s(c.f, 20), s(c.g, 20)].filter(Boolean).join('-'), doi: s(c.o, 200), url, accessed: today() };
  if (journal) { delete src.date; delete src.accessed; } for (const k in src) if (!src[k]) delete src[k];
  return { kind: 'text', name: title.slice(0, 160), text: String(c.x).replace(/\r/g, '').trim(), source: src, web: url, seen: today(), license: web(c.r) || undefined };
}
// Adds the page, or finds it if it is already here, so one page is always one document. c.mode: 'passage' keeps only what was selected.
export async function addClip(c) {
  const d = toDoc(c), raw = typeof c.q === 'string' ? c.q.trim() : '', pick = clean(raw), only = c.mode === 'passage' && pick; let doc = d.web && store.project.docs.find(x => x.web === d.web), said = '';
  if (!doc) { doc = await store.addDoc(only ? { ...d, text: raw, partial: true } : d); said = only ? L`Passage saved from “${doc.name}”.` : L`“${doc.name}” added.`; }
  else if (!only && doc.partial) { // the full text arrives after some passages: move their highlights onto it
    const mine = store.project.quotes.filter(q => q.docId === doc.id), spots = mine.map(q => q.cuts?.length ? null : locate(d.text, q.text)); doc.partial = undefined; store.clearUndo();
    if (spots.every(Boolean)) { doc.text = d.text; mine.forEach((q, i) => { [q.start, q.end] = spots[i]; q.text = d.text.slice(...spots[i]); }); } else doc.text += '\n\n' + d.text; said = L`The full text of “${doc.name}” was added.`;
  } else if (!pick) said = L`“${doc.name}” is already in this project.`;
  let at = pick && locate(doc.text, pick), q = null; if (pick && !at) { const n = doc.text.length + 2; doc.text += '\n\n' + raw; at = [n, n + raw.length]; } // a new passage, or a page that has changed since
  doc.hash = hash(doc.text); if (!doc.source?.type) doc.source = d.source;
  if (at) { q = store.project.quotes.find(x => x.docId === doc.id && x.start === at[0] && x.end === at[1]); said ||= q ? L`That passage is already highlighted in “${doc.name}”.` : L`New highlight in “${doc.name}”.`; q ||= { id: uid('q'), docId: doc.id, type: 'text', start: at[0], end: at[1], text: doc.text.slice(...at), tags: [], comment: '', star: false, coder: store.me, created: new Date().toISOString(), web: today() }; }
  store.edit(p => { if (q && !p.quotes.includes(q)) p.quotes.push(q); const sec = q && sections().find(x => x.id === c.section); if (sec) putIn(sec, q, true); }, { undo: !!q }); store.remember();
  return { docId: doc.id, quoteId: q?.id, text: [said, c.cut && !only ? L`The page was very long, so the end was left out.` : ''].filter(Boolean).join(' ') };
}
// The address of the page, scrolled to the passage in browsers that can do that.
export function pageLink(d, q) {
  const u = web(d?.source?.url); if (!u) return ''; const w = clean(q?.cuts?.length ? d.text.slice(q.start, q.end) : q?.text).split(' ').filter(Boolean), e = x => encodeURIComponent(x.join(' ')).replace(/-/g, '%2D'); return w.length ? `${u}#:~:text=${w.length > 12 ? `${e(w.slice(0, 5))},${e(w.slice(-5))}` : e(w)}` : u;
}

/* ---------- finding the open project ---------- */
const line = 'BroadcastChannel' in window ? new BroadcastChannel('tagbook-clip') : null, me = uid(); let seen = Date.now(), waiting = null; const onLine = new Set();
addEventListener('focus', () => { seen = Date.now(); });
export function listen(show) { // a tab with a project open takes pages sent from the other tabs
  line?.addEventListener('message', guard(async ({ data: m }) => {
    if (!store.project || store.status === 'conflict') return; if (m.type === 'who') line.postMessage({ type: 'here', id: me, at: seen, project: store.project.id, name: store.project.name, sections: sections().map(x => ({ id: x.id, title: x.title })) });
    if (m.type === 'clip' && m.to === me) { let r; try { r = await addClip(m.clip); } catch (e) { line.postMessage({ type: 'done', from: me, error: String(e.message || e) }); throw e; } line.postMessage({ type: 'done', from: me, text: r.text, project: store.project.name }); show(r); }
  }));
}
const ask = (msg, type, ms, last) => new Promise(done => { const got = [], on = ({ data: m }) => { if (m.type !== type) return; got.push(m); if (last) end(); }, end = () => { clearTimeout(t); line.removeEventListener('message', on); done(got); }, t = setTimeout(end, ms); line.addEventListener('message', on); line.postMessage(msg); });
export const pending = () => { if (!waiting) try { waiting = JSON.parse(sessionStorage.tagbookClip || 'null'); } catch { /* nothing waiting */ } return waiting; };
const keep = c => { waiting = c; try { c ? sessionStorage.tagbookClip = JSON.stringify(c) : delete sessionStorage.tagbookClip; } catch { /* stays in this tab only */ } };
export const take = () => { const c = pending(); keep(null); return c; };
// Looks for a page in the address and asks where it goes. Returns true if this tab has nothing more to do.
export async function receive(root, open, create) {
  const m = /^#clip=(.+)$/s.exec(location.hash); if (!m) return false; history.replaceState(null, '', location.pathname + location.search);
  let c; try { c = JSON.parse(decodeURIComponent(m[1])); } catch { c = null; } if (!c || typeof c.x !== 'string' || !c.x.trim() || !web(c.u)) { toast(L`That page could not be read.`, { bad: true }); return false; }
  const own = c.k === token(), pick = clean(typeof c.q === 'string' ? c.q : ''); delete c.k; const tabs = (line ? await ask({ type: 'who' }, 'here', 500) : []).sort((a, b) => b.at - a.at); // only the person's own button carries the key
  const send = async (to, opts) => {
    const [r] = await ask({ type: 'clip', to, clip: { ...c, ...opts } }, 'done', 10000, true); if (!r || r.error) { toast(r?.error || L`The project did not answer. Open its tab and try again.`, { bad: true }); return false; }
    const close = () => window.close(); fill(root, h('div', { class: 'boot stack', role: 'status' }, h('h2', {}, L`Saved to “${r.project}”`), h('p', {}, r.text), h('p', { class: 'small' }, L`You can close this tab and keep reading.`), h('div', {}, h('button', { class: 'btn', onclick: close }, L`Close`)))); setTimeout(close, 1600); return true;
  };
  const last = pref.mode || 'passage', mode = pick && (last === 'passage' || c.paid) ? 'passage' : 'page';
  if (own && pref.auto && tabs.length && !(c.paid && mode === 'page') && await send(tabs[0].id, { mode })) return true;
  const d = toDoc(c), recents = (await store.recents()).filter(r => !tabs.some(t => t.project === r.id)).slice(0, 12), src = d.source;
  return new Promise(done => {
    const sec = h('select'), secBox = field(L`Add the passage to a section`, sec), to = select([...tabs.map(t => ['t' + t.id, L`${t.name} (open now)`]), ...recents.map((r, i) => ['r' + i, r.name]), ['new', L`+ New project…`]], tabs[0] ? 't' + tabs[0].id : recents[0] ? 'r0' : 'new', () => draw());
    const radio = (v, t, help) => { const i = h('input', { type: 'radio', name: 'mode', value: v, checked: v === mode, onchange: () => draw() }); return h('label', { class: 'check' }, i, h('span', {}, t, h('span', { class: 'small', style: { display: 'block' } }, help))); }, kinds = h('div', { class: 'stack' }, pick && radio('passage', L`Only the passage I selected`, L`Keeps the quote with its source. More passages from this page go in the same document.`), radio('page', L`The full readable text`, L`For open access pages, or ones you may keep a copy of for your research. It saves only the text you can already see.`));
    const auto = check(L`Next time, send straight to the project that is open`, !!pref.auto, null, L`You can change this under Add from the web.`), what = () => kinds.querySelector('input:checked').value;
    const draw = () => { const t = tabs.find(t => 't' + t.id === to.value), ss = t?.sections || []; fill(sec, h('option', { value: '' }, L`No section`), ss.map(x => h('option', { value: x.id }, x.title))); secBox.hidden = !pick || !ss.length; auto.hidden = !t; }; draw();
    const save = h('button', { class: 'btn primary', onclick: e => busy(e.currentTarget, L`Saving…`, async () => {
      const opts = { mode: what(), section: sec.value }; pref.mode = opts.mode; if (!auto.hidden) pref.auto = auto.input.checked ? '1' : ''; const v = to.value; if (v[0] === 't') { if (await send(v.slice(1), opts)) done(true); return; }
      keep({ ...c, ...opts }); if (v === 'new') { await create(); if (!store.project) done(false); } else await open(recents[+v.slice(1)]); if (store.project) done(true);
    }) }, L`Save`);
    const row = (k, v) => v && [h('dt', {}, k), h('dd', {}, v)];
    fill(root, h('div', { class: 'home clipper' }, h('main', {}, h('div', { class: 'brand' }, h('span', { class: 'mark' }), 'Tagbook Web Clipper'), !own && h('div', { class: 'aibox' }, L`This page was not sent by the clipper in this browser. Save it only if you meant to.`), h('h2', {}, d.name), pick && h('blockquote', {}, pick.length > 400 ? pick.slice(0, 400) + '…' : pick),
      h('dl', { class: 'facts' }, row(L`Author`, src.authors?.replace(/\n/g, '; ')), row(L`Published by`, src.container), row(L`Publication date`, src.date || src.year), row(L`Web address`, src.url), row(L`Date you looked at it`, today()), row(L`License`, d.license)), !!c.paid && h('p', { class: 'aibox' }, L`This page says it is for subscribers. Saving only the passage is the safer choice.`),
      field(L`Project`, to), kinds, secBox, auto, h('div', { class: 'row' }, save, h('button', { class: 'btn quiet', onclick: () => { window.close(); done(false); } }, L`Cancel`))))); save.focus({ preventScroll: true });
  });
}
const pref = { get mode() { return read('tagbookClipMode'); }, set mode(v) { write('tagbookClipMode', v); }, get auto() { return read('tagbookClipAuto'); }, set auto(v) { write('tagbookClipAuto', v); } };
function read(k) { try { return localStorage[k] || ''; } catch { return ''; } } function write(k, v) { try { localStorage[k] = v; } catch { /* not remembered */ } }
export const waitingNote = redraw => { const c = pending(); return c && h('div', { class: 'aibox' }, h('p', {}, h('b', {}, toDoc(c).name)), h('p', {}, L`This page is ready. Open a project, or start a new one, and it will be added.`), h('button', { class: 'btn quiet', onclick: () => { take(); redraw(); } }, L`Do not add it`)); };

/* ---------- From the web ---------- */
export async function webDialog() {
  const link = h('a', { class: 'btn primary', href: bookmarklet(), draggable: 'true', onclick: e => { e.preventDefault(); toast(L`Drag this button up to your bookmarks bar. It works from there.`); } }, 'Tagbook Web Clipper');
  const url = h('input', { type: 'url', placeholder: 'https://' }), title = h('input'), text = h('textarea', { rows: 6, placeholder: L`Paste the text here` });
  text.addEventListener('paste', e => { const x = e.clipboardData.getData('text/html'); if (!x) return; e.preventDefault(); text.setRangeText(webText(x), text.selectionStart, text.selectionEnd, 'end'); });
  const r = await dialog({ title: 'Tagbook Web Clipper', ok: L`Add pasted page`, cancel: L`Close`, wide: true, body: [
    h('div', { class: 'stack' }, h('h3', {}, L`With one click, while you read`), h('p', {}, L`Set it up once: drag this button to your bookmarks bar.`), h('div', {}, link),
      h('ol', { class: 'steps' }, h('li', {}, L`Keep your project open in one tab, and read the article in another.`), h('li', {}, L`Select a passage and click the button in your bookmarks bar. Choose the project, and the passage is saved and highlighted there, with its source.`), h('li', {}, L`Select another passage and click again. Everything from one page stays in one document.`)), pref.auto && check(L`Ask me each time where to save`, false, v => { pref.auto = v ? '' : '1'; }),
      h('p', { class: 'small' }, L`If you do not see the bookmarks bar, press Ctrl+Shift+B, or Cmd+Shift+B on a Mac. It fills in the author, publisher and date when the page gives them, so check them. It does not save images or PDFs or open paid articles, and some sites may block it.`)),
    h('div', { class: 'stack' }, h('h3', {}, L`Or paste it`), h('p', { class: 'small' }, L`For phones, or sites where the button does not work.`), h('div', { class: 'two' }, field(L`Title`, title), field(L`Web address`, url)), text)],
    check: () => !clean(text.value) ? L`Paste the text first.` : !clean(title.value) ? L`Write the title.` : clean(url.value) && !web(clean(url.value)) ? L`The web address should start with https://` : '' });
  if (!r) return null; const u = web(clean(url.value)); return addClip({ u, t: title.value, s: u ? new URL(u).hostname.replace(/^www\./, '') : '', x: text.value });
}
