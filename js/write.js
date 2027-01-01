// The Write tab: sections, the quotes waiting for each one, and a plain writing space with citations that can change style.
// This is for thinking and drafting. Layout, tables and figures belong in Word, so the draft is made to be copied out.
import { h, fill, clean, plural, cmp, download, safeName, uid, loadScript } from './util.js';
import { store } from './store.js';
import { ui, jump, go } from './app.js';
import { toast, guard, dialog, prompt, field, check, select, busy } from './ui.js';
import { where, quoteText } from './excel.js';
import { L, lang } from './i18n.js';
import { aiUse } from './ai.js';
import { pageLink } from './clip.js';
import * as C from './cite.js';

const P = () => store.project, now = () => new Date().toISOString().slice(0, 10);
export const sections = () => P().sections ||= [];
const style = () => P().citeStyle || 'apa', textLang = () => P().citeLang || lang;
const quiet = fn => store.edit(fn, { undo: false }); // undo covers tags and highlights; the writing space has its own
const newSection = (title, more) => ({ id: uid('s'), title, level: 1, blocks: [], quotes: [], tags: [], skip: [], ...more });
export const sectionQuotes = s => P().quotes.filter(q => s.quotes.includes(q.id) || q.tags.some(t => s.tags.includes(t)) && !s.skip.includes(q.id));
export const inSection = (s, q) => s.quotes.includes(q.id) || q.tags.some(t => s.tags.includes(t)) && !s.skip.includes(q.id);
export function putIn(s, q, on) { // call inside store.edit
  s.quotes = s.quotes.filter(x => x !== q.id); s.skip = s.skip.filter(x => x !== q.id);
  if (on) { if (!inSection(s, q)) s.quotes.push(q.id); } else if (inSection(s, q)) s.skip.push(q.id);
}
export async function addSection() { const n = await prompt(L`New section`, L`Section name`, '', { ok: L`Add section` }); if (!n) return null; const s = newSection(n); quiet(() => { sections().push(s); }); return s; }
const current = () => sections().find(s => s.id === ui.sectionId) || sections()[0];
const usedIds = () => new Set(sections().flatMap(s => s.blocks.flatMap(b => b.c.map(r => r.cite?.q).filter(Boolean))));

/* ---------- the writing space: blocks <-> page ---------- */
function runNode(r, cx) {
  if (r.cite) return chipNode(r.cite, cx); let n = document.createDocumentFragment(); r.s.split('\n').forEach((t, i) => { if (i) n.append(h('br')); if (t) n.append(t); });
  if (r.w) n = h('a', { href: '#wiki' }, n); if (r.i) n = h('i', {}, n); if (r.b) n = h('b', {}, n); return n;
}
function chipNode(c, cx) { const d = C.docOf(c, cx), e = h('span', { class: 'cite' + (!d || !C.isReady(d) ? ' todo' : ''), contenteditable: 'false', title: d ? d.name : L`Deleted passage` }, C.chipText(c, cx)); e.dataset.cite = JSON.stringify(c); return e; }
const blockNode = (b, cx) => { const p = h('p', { class: b.q ? 'q' : '' }, b.c.map(r => runNode(r, cx))); if (!b.c.length || b.c.at(-1)?.s?.endsWith('\n')) p.append(h('br')); return p; };
const BLOCK = /^(P|DIV|LI|UL|OL|H[1-6]|BLOCKQUOTE|TR|TABLE|TBODY|SECTION|ARTICLE|PRE)$/, SKIP = /^(STYLE|SCRIPT|TITLE|META|LINK|HEAD|IMG|SVG|TEMPLATE)$/i;
// Keeps only what Tagbook understands, so pasted pages bring their words and nothing else.
function readBlocks(root) {
  const out = []; let b = null;
  const put = r => { b ||= (out.push({ c: [] }), out.at(-1)); const l = b.c.at(-1); if (r.s && l?.s && !l.b === !r.b && !l.i === !r.i && !l.w === !r.w) l.s += r.s; else b.c.push(r); };
  const walk = (n, f) => {
    if (n.nodeType === 3) { const s = n.data.replace(/\u00a0/g, ' ').replace(/[\r\n\t]+/g, ' '); if (s && (b || s.trim())) put({ s, ...f }); return; }
    if (n.nodeType !== 1 || SKIP.test(n.nodeName)) return;
    if (n.dataset?.cite) { try { const c = JSON.parse(n.dataset.cite), k = {}; for (const x of ['q', 'd', 'p']) if (typeof c[x] === 'string') k[x] = c[x]; if (c.y) k.y = true; put({ cite: k }); } catch { /* not ours */ } return; }
    if (n.nodeName === 'BR') { if (n.nextSibling) put({ s: '\n', ...f }); return; }
    if (BLOCK.test(n.nodeName)) { b = { c: [] }; if (n.classList.contains('q') || n.nodeName === 'BLOCKQUOTE') b.q = 1; out.push(b); for (const k of n.childNodes) walk(k, f); b = null; return; }
    const g = { ...f }; if (/^(B|STRONG)$/.test(n.nodeName) && n.style.fontWeight !== 'normal') g.b = 1; if (/^(I|EM)$/.test(n.nodeName)) g.i = 1; if (n.nodeName === 'A' && n.getAttribute('href') === '#wiki') g.w = 1;
    for (const k of n.childNodes) walk(k, g);
  };
  for (const n of root.childNodes) walk(n, {}); return out;
}
const html = (blocks, cx) => { const d = h('div', {}, blocks.map(b => blockNode(b, cx))); return d.innerHTML; };
const context = () => C.context(P(), style(), textLang());

/* ---------- the view ---------- */
let el, ed, caret, listEl, quoteEl, countEl;
document.addEventListener('selectionchange', () => { const s = getSelection(); if (ed && s.rangeCount && ed.contains(s.anchorNode)) caret = s.getRangeAt(0).cloneRange(); });
export function writeView(host) {
  el = host; ed = caret = null; const s = current(); ui.sectionId = s?.id; ui.quotesFrom ||= 'section';
  if (!s) return fill(el, h('div', { class: 'page' }, h('div', { class: 'empty', style: { paddingTop: '12vh' } }, h('h2', { style: { color: 'var(--ink)', marginBottom: '8px' } }, L`Plan what you are going to write`), h('p', { style: { marginBottom: '16px' } }, L`Make a section for each part of your text. Then send quotes to them as you read and tag, and write with everything beside you.`),
    h('div', { class: 'row', style: { justifyContent: 'center' } }, P().tags.length > 0 && h('button', { class: 'btn primary', onclick: guard(fromTags) }, L`Start from my tags`), h('button', { class: 'btn' + (P().tags.length ? '' : ' primary'), onclick: guard(add) }, L`New section`)))));
  listEl = h('div', { class: 'scroll' }); quoteEl = h('div', { class: 'stack' }); countEl = h('span', { class: 'small' });
  const title = h('input', { class: 'sectitle', value: s.title, 'aria-label': L`Section name`, onchange: e => { const v = clean(e.target.value); if (!v) { e.target.value = s.title; return; } quiet(() => { s.title = v; }); drawList(); } });
  const tool = (label, tip, run, cls) => h('button', { class: 'btn quiet', title: tip, 'aria-label': tip, onmousedown: e => e.preventDefault(), onclick: run }, h('span', { class: cls || '' }, label)), cmd = (c, v) => () => { focusEd(); document.execCommand(c, false, v); };
  ed = h('div', { class: 'draft', contenteditable: 'true', role: 'textbox', 'aria-multiline': 'true', 'aria-label': L`Writing space`, 'data-hint': L`Write here. Use the quotes on the right to add them with their citation.`, spellcheck: 'true', lang: textLang() }); document.execCommand('defaultParagraphSeparator', false, 'p');
  ed.append(...s.blocks.map(b => blockNode(b, context()))); empty();
  past = []; future = []; lastType = 0; state = snap();
  ed.addEventListener('input', () => { const t = Date.now(); if (t - lastType > 1200) keep(); lastType = t; save(); });
  ed.addEventListener('keydown', e => { const k = e.key.toLowerCase(); if (!(e.ctrlKey || e.metaKey) || e.altKey || k !== 'z' && k !== 'y') return; e.preventDefault(); k === 'y' || e.shiftKey ? step(future, past) : step(past, future); });
  ed.addEventListener('beforeinput', e => { if (/^history/.test(e.inputType)) { e.preventDefault(); e.inputType === 'historyUndo' ? step(past, future) : step(future, past); } });
  ed.addEventListener('beforeinput', e => { // typing a period right after a citation closes the gap
    const q = getSelection(), n = q.anchorNode; if (e.inputType === 'insertText' && /^[.,;:!?)]$/.test(e.data || '') && q.isCollapsed && n?.nodeType === 3 && q.anchorOffset === 1 && /^\s/.test(n.data) && n.previousSibling?.classList?.contains('cite')) n.deleteData(0, 1);
  });
  ed.addEventListener('beforeinput', e => { if (/^format(Underline|StrikeThrough|FontName|FontColor|FontSize|Justify)|insert(Ordered|Unordered)List|insertHorizontalRule|insertLink/.test(e.inputType) && !linking) e.preventDefault(); });
  ed.addEventListener('paste', e => {
    e.preventDefault(); const rich = e.clipboardData.getData('text/html'), plain = e.clipboardData.getData('text/plain'); let bs = rich ? readBlocks(new DOMParser().parseFromString(rich, 'text/html').body) : [];
    bs = bs.filter(b => b.c.some(r => r.cite || r.s.trim())); if (!bs.length) bs = plain.split(/\r?\n(?:\s*\r?\n)*/).filter(x => x.trim()).map(t => ({ c: [{ s: t }] })); if (bs.length) insert(bs);
  });
  ed.addEventListener('drop', e => { if (![...e.dataTransfer.types].includes('Files')) e.preventDefault(); }); ed.addEventListener('dragstart', e => e.preventDefault());
  ed.addEventListener('click', e => { const c = e.target.closest('.cite'); if (c) guard(citeDialog)(c); });
  fill(el, h('div', { class: 'work write' }, h('nav', { class: 'side' }, h('header', {}, h('h3', {}, L`Sections`), h('button', { class: 'btn', onclick: guard(add) }, L`New section`)), listEl, P().tags.length > 0 && h('div', { class: 'find' }, h('button', { class: 'btn quiet', onclick: guard(fromTags) }, L`Add sections from tags`))),
    h('div', { class: 'center' }, h('div', { class: 'docbar' }, tool('B', L`Bold`, cmd('bold'), 'tb'), tool('I', L`Italic`, cmd('italic'), 'ti'), tool('“ ”', L`Block quote`, toggleQuote), style() === 'wiki' && tool('[[ ]]', L`Wikipedia link: select the words first`, wikiLink), h('span', { class: 'grow' }), countEl,
      small(L`Citation style`, select(C.STYLES.map(([v, t]) => [v, L(t)]), style(), v => { quiet(() => { P().citeStyle = v; }); writeView(el); })), small(style() === 'wiki' ? L`Which Wikipedia` : L`Language of the text`, select([['en', 'English'], ['es', 'Español']], textLang(), v => { quiet(() => { P().citeLang = v; }); writeView(el); })),
      h('button', { class: 'btn primary', onclick: guard(copyDialog) }, L`Copy or download`)), h('div', { class: 'host' }, h('div', { class: 'paper' }, title, s.ai && h('div', { class: 'aibox' }, check(L`This section began with an AI draft`, true, v => quiet(() => { if (v) s.ai = true; else delete s.ai; }), L`Check it against your sources and make it yours. Many journals and universities ask you to disclose this.`)), ed))),
    h('aside', { class: 'side info' }, quoteEl)));
  drawList(); drawQuotes(); count();
}
const small = (label, s) => { s.setAttribute('aria-label', label); s.title = label; s.style.width = 'auto'; s.style.maxWidth = '170px'; return s; };
export function refreshWrite() { if (!listEl?.isConnected || !current() || current().id !== ui.sectionId) return writeView(el); drawList(); if (!quoteEl.contains(document.activeElement?.closest('input,select'))) drawQuotes(); redrawChips(); }
const add = async () => { const s = await addSection(); if (s) { ui.sectionId = s.id; writeView(el); } };
const empty = () => ed.classList.toggle('blank', !ed.textContent.trim() && !ed.querySelector('.cite'));
const count = () => { const n = clean(ed.innerText.replace(/\([^)]*\)/g, m => m)).split(' ').filter(Boolean).length; fill(countEl, plural(n, 'word')); };
function save() { // straight into the project; the file is written a moment later
  const s = current(), before = [...usedIds()].join(); s.blocks = readBlocks(ed).filter((b, i, a) => b.c.length || a.length > 1); store.touch(); empty(); count(); state = snap(); if ([...usedIds()].join() !== before) { redrawChips(); drawQuotes(); }
}
function redrawChips() { const cx = context(); for (const c of ed.querySelectorAll('.cite')) { const k = JSON.parse(c.dataset.cite), t = C.chipText(k, cx), d = C.docOf(k, cx); if (c.textContent !== t) c.textContent = t; c.classList.toggle('todo', !d || !C.isReady(d)); } }
function focusEd() {
  ed.focus({ preventScroll: true }); const s = getSelection(), r = caret && ed.contains(caret.startContainer) ? caret : null; if (r) { s.removeAllRanges(); s.addRange(r); return; }
  const e = document.createRange(); if (ed.lastElementChild) { e.selectNodeContents(ed.lastElementChild); e.collapse(false); } else { ed.append(h('p', {}, h('br'))); e.setStart(ed.firstChild, 0); } s.removeAllRanges(); s.addRange(e);
}
const here = () => { let n = getSelection().anchorNode; while (n && n.parentNode !== ed) n = n.parentNode; return n; };
function caretTo(n, end) { const r = document.createRange(), s = getSelection(); r.selectNodeContents(n); r.collapse(!end); s.removeAllRanges(); s.addRange(r); caret = r.cloneRange(); }
function insert(bs) { // one plain block goes into the line; anything else becomes paragraphs of its own
  focusEd(); keep(); lastType = 0; const cx = context(), s = getSelection(); if (!s.isCollapsed) s.getRangeAt(0).deleteContents();
  let at = here(); if (at?.nodeType !== 1) { const p = h('p'); if (at) { at.replaceWith(p); p.append(at); } else ed.append(p); caretTo(p, true); at = p; } const r = s.getRangeAt(0);
  const chip = r.startContainer.parentElement?.closest('.cite'); if (chip) { r.setStartAfter(chip); r.collapse(true); }
  if (bs.length === 1 && !bs[0].q) {
    const lead = r.cloneRange(); lead.setStart(at, 0); const f = document.createDocumentFragment(); if ((bs[0].c[0].cite || /^“/.test(bs[0].c[0].s)) && /[^\s(\[“‘¿¡]$/.test(lead.toString())) f.append(' '); f.append(...bs[0].c.map(x => runNode(x, cx))); const last = f.lastChild; for (const x of [...at.querySelectorAll('br')]) if (x === at.lastChild && at.childNodes.length === 1 && r.startContainer === at) x.remove(); getSelection().getRangeAt(0).insertNode(f);
    const e = document.createRange(); last.nodeType === 3 ? e.setStart(last, last.length) : e.setStartAfter(last); s.removeAllRanges(); s.addRange(e); caret = e.cloneRange(); return save();
  }
  const ns = bs.map(b => blockNode(b, cx)), last = ns.at(-1), tail = r.cloneRange(); tail.setEnd(at, at.childNodes.length); const rest = tail.extractContents(); at.after(...ns);
  if (rest.textContent.trim()) { const p = h('p', { class: at.className }, rest); if (p.firstChild?.nodeType === 3) p.firstChild.data = p.firstChild.data.trimStart(); last.after(p); } if (!at.textContent.trim()) at.remove();
  if (!last.nextElementSibling) last.after(h('p', {}, h('br'))); caretTo(last.nextElementSibling); save(); last.scrollIntoView({ block: 'nearest' });
}
// Undo for the writing space: whole copies of the section, one for each burst of typing or button press.
let past = [], future = [], lastType = 0, state = null;
function snap() { const q = getSelection(), b = ed.contains(q.anchorNode) ? here() : null; let at = null; if (b?.nodeType === 1) { const r = document.createRange(); r.selectNodeContents(b); r.setEnd(q.anchorNode, q.anchorOffset); at = [[...ed.children].indexOf(b), r.toString().length]; } return { blocks: JSON.stringify(readBlocks(ed)), at }; }
function keep() { if (past.at(-1)?.blocks !== state.blocks) past.push(state); if (past.length > 100) past.shift(); future = []; }
function step(from, to) {
  if (!from.length) return; to.push(snap()); const k = from.pop(), cx = context(); ed.replaceChildren(...JSON.parse(k.blocks).map(b => blockNode(b, cx))); lastType = 0; save(); ed.focus({ preventScroll: true });
  const b = k.at && ed.children[k.at[0]]; if (!b) return ed.lastElementChild && caretTo(ed.lastElementChild, true); let left = k.at[1]; const w = document.createTreeWalker(b, NodeFilter.SHOW_TEXT); let n;
  while ((n = w.nextNode())) { if (left <= n.length && !n.parentElement.closest('.cite')) { const r = document.createRange(), q = getSelection(); r.setStart(n, left); q.removeAllRanges(); q.addRange(r); return; } left -= n.length; } caretTo(b, true);
}
function toggleQuote() { focusEd(); keep(); const r = getSelection().getRangeAt(0), ps = [...ed.children].filter(p => r.intersectsNode(p)), on = ps.every(p => p.classList.contains('q')); ps.forEach(p => p.classList.toggle('q', !on)); save(); }
let linking = false;
function wikiLink() { focusEd(); const s = getSelection(); if (s.isCollapsed) return toast(L`Select the words to link first.`); linking = true; const inLink = s.anchorNode.parentElement?.closest('a') || s.focusNode.parentElement?.closest('a'); document.execCommand(inLink ? 'unlink' : 'createLink', false, '#wiki'); linking = false; save(); }

/* ---------- sections ---------- */
function drawList() {
  const ss = sections(), used = usedIds(), move = (s, to) => { const i = ss.indexOf(s); if (to < 0 || to >= ss.length) return; quiet(() => { ss.splice(i, 1); ss.splice(to, 0, s); }); };
  fill(listEl, ss.map((s, i) => { const qs = sectionQuotes(s), left = qs.filter(q => !used.has(q.id)).length, on = s.id === ui.sectionId; return h('div', { class: 'secrow' + (on ? ' on' : ''), draggable: 'true', ondragstart: e => e.dataTransfer.setData('text/section', s.id), ondragover: e => { if (e.dataTransfer.types.includes('text/section')) { e.preventDefault(); e.currentTarget.classList.add('drop'); } }, ondragleave: e => e.currentTarget.classList.remove('drop'), ondrop: e => { const x = ss.find(y => y.id === e.dataTransfer.getData('text/section')); if (x) { e.preventDefault(); e.stopPropagation(); move(x, i); } } },
    h('button', { class: 'item' + (on ? ' on' : ''), 'aria-current': on ? 'true' : null, style: { paddingLeft: 8 + ((s.level || 1) - 1) * 16 + 'px' }, onclick: () => { ui.sectionId = s.id; ui.quotesFrom = 'section'; writeView(el); } }, h('span', { class: 't' }, s.title), h('span', { class: 'n', title: L`Quotes not used yet` }, left || (qs.length ? '✓' : ''))),
    on && h('div', { class: 'row sectools' }, h('button', { class: 'btn quiet', title: L`Move up`, 'aria-label': L`Move up`, disabled: !i, onclick: () => move(s, i - 1) }, '↑'), h('button', { class: 'btn quiet', title: L`Move down`, 'aria-label': L`Move down`, disabled: i === ss.length - 1, onclick: () => move(s, i + 1) }, '↓'),
      h('button', { class: 'btn quiet', title: s.level === 2 ? L`Make it a main section` : L`Make it a subsection`, 'aria-label': s.level === 2 ? L`Make it a main section` : L`Make it a subsection`, onclick: () => quiet(() => { s.level = s.level === 2 ? 1 : 2; }) }, s.level === 2 ? '⇤' : '⇥'), h('span', { class: 'grow' }), h('button', { class: 'btn quiet danger', onclick: () => remove(s) }, L`Delete`))); }));
}
function remove(s) {
  const ss = sections(), i = ss.indexOf(s); ui.sectionId = (ss[i + 1] || ss[i - 1])?.id; quiet(() => { ss.splice(i, 1); });
  writeView(el); toast(L`“${s.title}” deleted, with what was written in it.`, { ms: 10000, action: L`Undo`, onAction: () => { quiet(() => { sections().splice(i, 0, s); }); ui.sectionId = s.id; if (ui.view === 'write') writeView(el); } });
}
const fromText = (text, refs) => clean(text) ? text.split(/\n+/).filter(x => x.trim()).map(line => ({ c: line.split(/(\[\d+\])/).filter(Boolean).map(x => { const r = /^\[\d+\]$/.test(x) && (refs || []).find(r => `[${r.n}]` === x); return r ? { cite: r.quoteId ? { q: r.quoteId, d: store.quote(r.quoteId)?.docId } : { d: r.docId } } : { s: x }; }) })) : [];
async function fromTags() {
  const have = new Set(sections().flatMap(s => s.tags)), rows = store.tree().filter(({ tag }) => !have.has(tag.id)).map(({ tag, depth }) => { const c = check(h('span', { class: 'chip', style: { '--c': tag.color } }, tag.name), true); c.style.paddingLeft = Math.min(depth, 3) * 18 + 'px'; return { tag, depth, c }; });
  if (!rows.length) return toast(L`Every tag already has a section.`);
  const ok = await dialog({ title: L`Sections from tags`, ok: L`Add sections`, body: [h('p', {}, L`Each tag you choose becomes a section that fills with its highlights, including the ones you tag later. If the tag has a summary, the section starts with it.`), h('div', { style: { maxHeight: '46vh', overflow: 'auto', display: 'grid', gap: '6px' } }, rows.map(r => r.c))], check: () => rows.some(r => r.c.input.checked) ? '' : L`Choose at least one tag.` }); if (!ok) return;
  const on = new Set(rows.filter(r => r.c.input.checked).map(r => r.tag.id)), made = rows.filter(r => on.has(r.tag.id)).map(({ tag }) => newSection(tag.name, { level: on.has(tag.parent) || have.has(tag.parent) ? 2 : 1, tags: [tag.id], blocks: fromText(tag.summary || '', tag.refs), ...(tag.summaryAI && clean(tag.summary) && { ai: true }) }));
  quiet(() => { sections().push(...made); }); ui.sectionId = made[0].id; writeView(el);
}

/* ---------- quotes and sources beside the text ---------- */
function drawQuotes() {
  const s = current(), from = ui.quotesFrom, tab = (id, t) => h('button', { class: 'btn quiet' + (from === id ? ' on' : ''), 'aria-pressed': String(from === id), onclick: () => { ui.quotesFrom = id; drawQuotes(); } }, t), y = quoteEl.parentElement?.scrollTop;
  const top = h('div', { class: 'row qtabs', style: { gap: '4px' } }, tab('section', L`This section`), tab('all', L`All highlights`), tab('sources', L`Sources`));
  if (from === 'sources') return fill(quoteEl, top, sourceList()); const list = h('div', { class: 'stack' });
  const draw = () => {
    const used = usedIds(), f = clean(ui.quoteFind).toLowerCase(), order = new Map(P().docs.map((d, i) => [d.id, i])); let qs = from === 'section' ? sectionQuotes(s) : P().quotes.filter(q => !f || [q.text, q.comment, store.doc(q.docId)?.name, ...q.tags.map(t => store.path(t))].join(' ').toLowerCase().includes(f));
    qs = qs.filter(q => store.doc(q.docId)).sort((a, b) => used.has(a.id) - used.has(b.id) || order.get(a.docId) - order.get(b.docId) || (a.start || 0) - (b.start || 0));
    fill(list, qs.slice(0, 150).map(q => card(q, s, used)), qs.length > 150 && h('p', { class: 'small' }, L`Showing the first 150. Search to find the rest.`), !qs.length && h('p', { class: 'small' }, from === 'section' ? L`No quotes here yet. Choose this section when you tag a passage, pick a tag below, or look in All highlights.` : L`No highlights found.`));
  };
  const more = store.tree().filter(({ tag }) => !s.tags.includes(tag.id));
  fill(quoteEl, top, from === 'all' && h('input', { type: 'search', placeholder: L`Search words, tags or documents`, 'aria-label': L`Search`, value: ui.quoteFind || '', oninput: e => { ui.quoteFind = e.target.value; draw(); } }), list,
    from === 'section' && P().tags.length > 0 && h('div', { class: 'stack', style: { gap: '6px' } }, h('b', { class: 'small' }, L`Fill from tags`), s.tags.length > 0 && h('div', { class: 'row', style: { gap: '4px' } }, s.tags.map(id => { const t = store.tag(id); return t && h('span', { class: 'chip', style: { '--c': t.color } }, store.path(id), h('button', { 'aria-label': L`Remove ${t.name}`, onclick: () => quiet(() => { s.tags = s.tags.filter(x => x !== id); }) }, '×')); })),
      more.length > 0 && select([['', L`Add everything tagged…`], ...more.map(({ tag }) => [tag.id, store.path(tag.id)])], '', v => { document.activeElement.blur(); if (v) quiet(() => { s.tags.push(v); }); }))); draw(); if (y) quoteEl.parentElement.scrollTop = y;
}
function card(q, s, used) {
  const d = store.doc(q.docId), on = inSection(s, q), act = (t, tip, fn, cls = 'btn quiet') => h('button', { class: cls, title: tip, onmousedown: e => e.preventDefault(), onclick: fn }, t), pic = !clean(q.text);
  return h('div', { class: 'sugg' + (used.has(q.id) ? ' used' : '') }, h('blockquote', { title: L`Show in the document`, onclick: () => jump({ quoteId: q.id }) }, q.star && h('span', { class: 'star' }, '★ '), quoteText(q).slice(0, 260) + (quoteText(q).length > 260 ? '…' : '')), q.comment && h('p', { class: 'small', style: { color: 'var(--ink)' } }, q.comment),
    h('p', { class: 'small' }, `${d.name}, ${where(d, q)}`, used.has(q.id) && h('b', {}, ' ✓ ', L`used`)),
    h('div', { class: 'row', style: { gap: '4px' } }, !pic && act(L`Insert quote`, L`Put the words and the citation in your text`, () => insertQuote(q), 'btn'), act(L`Cite only`, L`Put only the citation, for when you use your own words`, () => insert([{ c: [{ cite: { q: q.id, d: q.docId } }, { s: ' ' }] }])),
      act(on ? L`Take out` : L`Add here`, on ? L`Take it out of this section` : L`Add it to this section`, () => quiet(() => putIn(s, q, !on)))));
}
function insertQuote(q) {
  const t = clean(q.text), cite = { cite: { q: q.id, d: q.docId } };
  if (t.split(' ').length >= C.BLOCK_WORDS[style()]) return insert([{ q: 1, c: [{ s: t + ' ' }, cite] }]);
  insert([{ c: [{ s: `“${t.replace(/[.,;]$/, '').replace(/“([^”]*)”|"([^"]*)"/g, (_, a, b) => `‘${a ?? b}’`)}” ` }, cite, { s: ' ' }] }]);
}
const FIELD = { type: 'Kind of source', authors: 'Authors', year: 'Year', title: 'Title', container: 'Where it was published', publisher: 'Publisher', pages: 'Pages', url: 'Web address' };
const fieldList = ks => ks.map(k => L(FIELD[k]).toLowerCase()).join(', ');
function sourceList() {
  const ds = [...P().docs].sort((a, b) => cmp(a.name, b.name)), cx = C.context(P(), style() === 'wiki' ? 'apa' : style(), textLang());
  return [h('p', { class: 'small' }, L`Fill in the details once and every citation follows the style you choose.`), ds.map(d => { const m = C.missing(d); return h('div', { class: 'sugg' }, h('b', {}, d.name), C.isReady(d) && !C.isOwn(d) && h('p', { class: 'small', style: { overflowWrap: 'anywhere' } }, C.reference(d, cx).map(r => r.i ? h('i', {}, r.s) : r.s)), C.isOwn(d) && h('p', { class: 'small' }, L`Cited as ${clean(d.source.label) || d.name}`), m.length > 0 && h('p', { class: 'small', style: { color: 'var(--bad)' } }, d.source?.type ? L`Still missing: ${fieldList(m)}` : L`No source details yet`),
    h('div', { class: 'row', style: { gap: '4px' } }, h('button', { class: 'btn', onclick: guard(() => sourceDialog(d)) }, d.source?.type ? L`Edit details` : L`Add details`), h('button', { class: 'btn quiet', onmousedown: e => e.preventDefault(), onclick: () => insert([{ c: [{ cite: { d: d.id } }, { s: ' ' }] }]) }, L`Cite`))); }), !ds.length && h('p', { class: 'small' }, L`Add documents to see them here.`)];
}

/* ---------- source details ---------- */
const USES = { article: ['authors', 'year', 'title', 'container', 'volume', 'issue', 'pages', 'doi', 'url'], book: ['authors', 'year', 'title', 'publisher', 'isbn', 'doi', 'url'], chapter: ['authors', 'year', 'title', 'container', 'editors', 'pages', 'publisher', 'isbn', 'doi', 'url'], report: ['authors', 'year', 'title', 'publisher', 'doi', 'url'], news: ['authors', 'year', 'date', 'title', 'container', 'url', 'accessed'], web: ['authors', 'year', 'date', 'title', 'container', 'url', 'accessed'], own: ['label'] };
const BOX = { article: 'Journal', chapter: 'Title of the book', news: 'Newspaper or magazine', web: 'Website' };
export async function sourceDialog(d) {
  const v = { ...d.source }, box = h('div', { class: 'stack' }), inp = {}; let type = v.type || '';
  const mk = (k, label, help, more = {}) => field(label, inp[k] = h(more.rows ? 'textarea' : 'input', { value: v[k] || '', oninput: e => { v[k] = e.target.value; }, ...more }), help);
  const draw = () => { const u = new Set(USES[type] || []), on = (k, ...a) => u.has(k) && mk(k, ...a);
    fill(box, on('label', L`How to cite it`, L`For example, Participant 3. Do not use real names if you promised privacy. Your own material does not go in the reference list.`, { placeholder: d.name }),
      on('authors', L`Authors`, L`One per line: last name, comma, first name. For an organization, write only its name.`, { rows: 3, placeholder: L`Rivera, Ana\nSoto, Luis` }), u.size > 1 && h('div', { class: 'two' }, on('year', L`Year`, null, { inputmode: 'numeric' }), on('date', L`Exact date, if it has one`, null, { type: 'date' })), on('title', type === 'chapter' ? L`Title of the chapter` : L`Title`, L`Write it with the capital letters your style asks for.`),
      on('container', L(BOX[type] || '')), on('editors', L`Editors`, L`One per line: last name, comma, first name.`, { rows: 2 }), on('publisher', type === 'report' ? L`Organization that published it` : L`Publisher`), h('div', { class: 'two' }, on('volume', L`Volume`), on('issue', L`Issue`), on('pages', L`Pages`, null, { placeholder: '233–250' }), on('isbn', 'ISBN')),
      on('doi', 'DOI', null, { placeholder: '10.1000/xyz123' }), on('url', L`Web address`, null, { placeholder: 'https://' }), on('accessed', L`Date you looked at it`, null, { type: 'date' }),
      d.kind === 'pdf' && type && type !== 'own' && mk('firstPage', L`Number printed on the first page of the PDF`, L`So citations use the printed page numbers. If the PDF starts on page 233 of the journal, write 233.`, { inputmode: 'numeric', placeholder: String(C.firstPage({ ...d, source: { ...v, type, firstPage: '' } }).n) })); };
  draw(); if (!v.accessed) v.accessed = '';
  const ok = await dialog({ title: L`Source: ${d.name}`, ok: L`Save`, body: [field(L`Kind of source`, select(C.TYPES.map(([a, b]) => [a, L(b)]), type, x => { type = x; draw(); })), box], check: () => type && type !== 'own' && !clean(v.title) ? L`Write the title.` : clean(v.firstPage) && !(parseInt(v.firstPage, 10) > 0) ? L`The first page must be a number.` : '' }); if (!ok) return false;
  quiet(() => { const keep = { type }; for (const k of [...(USES[type] || []), 'firstPage']) { const x = ['authors', 'editors'].includes(k) ? (v[k] || '').trim() : clean(v[k]); if (x) keep[k] = x; } d.source = type ? keep : undefined; }); return true;
}
export function sourceRow(d) { // in the details panel beside a document
  const cx = C.context(P(), style() === 'wiki' ? 'apa' : style(), textLang()), r = C.isOwn(d) ? [{ s: L`Cited as ${clean(d.source.label) || d.name}` }] : C.isReady(d) ? C.reference(d, cx) : [{ s: L`Add author, year and title to cite this document when you write.` }];
  return h('div', { class: 'stack' }, h('h3', {}, L`Source`), h('p', { class: 'small', style: { overflowWrap: 'anywhere' } }, r.map(x => x.i ? h('i', {}, x.s) : x.s)), d.seen && h('p', { class: 'small' }, L`Saved from the web on ${d.seen}.`, d.partial && [' ', L`Only the passages you chose.`], d.license && [' ', h('a', { href: d.license, target: '_blank', rel: 'noopener noreferrer' }, L`License`)]), h('div', {}, h('button', { class: 'btn', onclick: guard(() => sourceDialog(d)) }, d.source?.type ? L`Edit details` : L`Add source details`), /^https?:/.test(d.source?.url || '') && h('a', { class: 'btn quiet', href: pageLink(d), target: '_blank', rel: 'noopener noreferrer' }, L`Open the page`)));
}
async function citeDialog(chip) {
  const c = JSON.parse(chip.dataset.cite), cx = context(), d = C.docOf(c, cx), q = c.q && store.quote(c.q), at = d && q ? C.place(d, q) : {}, p = h('input', { value: c.p || '', placeholder: at.page || at.time || (at.para ? L`Paragraph ${at.para}` : '') }), y = check(L`The author is already named in the sentence`, c.y, null, L`Leaves out the name: Rivera (2021) found…`); let act = 'ok';
  const leave = (a, t, cls = 'btn') => h('button', { class: cls, type: 'button', onclick: e => { act = a; e.target.closest('dialog').close(); } }, t);
  const ok = await dialog({ title: L`Citation`, ok: L`Save`, body: [h('p', {}, d ? d.name : L`This document is no longer in the project.`), d && field(L`Page`, p, L`Leave it empty to use the place where the highlight is.`), d && !['vancouver', 'notes', 'wiki'].includes(style()) && y, h('div', { class: 'row' }, q && leave('go', L`Go to the passage`), d && pageLink(d, q) && h('a', { class: 'btn', href: pageLink(d, q), target: '_blank', rel: 'noopener noreferrer' }, L`See it on the website`), d && leave('source', d.source?.type ? L`Edit source details` : L`Add source details`), leave('del', L`Remove citation`, 'btn quiet danger'))] });
  if (ok) { keep(); if (clean(p.value)) c.p = clean(p.value); else delete c.p; if (y.input.checked) c.y = true; else delete c.y; chip.dataset.cite = JSON.stringify(c); redrawChips(); save(); }
  else if (act === 'go') jump({ quoteId: c.q }); else if (act === 'source') await sourceDialog(d); else if (act === 'del') { keep(); chip.remove(); save(); }
}

/* ---------- out to Word or Wikipedia ---------- */
const esc = s => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]).replace(/\n/g, '<br>');
const runHtml = r => r.note ? `<sup>${r.note}</sup>` : (t => { if (r.i) t = `<i>${t}</i>`; if (r.b) t = `<b>${t}</b>`; return t; })(esc(r.s));
function toHtml(b) {
  const hang = rs => `<p style="margin-left:0.5in;text-indent:-0.5in">${rs.map(runHtml).join('')}</p>`;
  return b.blocks.map(x => x.h ? `<h${x.h}>${esc(x.text)}</h${x.h}>` : x.q ? `<p style="margin-left:0.5in">${x.c.map(runHtml).join('')}</p>` : `<p>${x.c.map(runHtml).join('')}</p>`).join('') + (b.notes.length ? `<h1>${esc(b.notesHeading)}</h1>` + b.notes.map((n, i) => `<p>${i + 1}. ${n.map(runHtml).join('')}</p>`).join('') : '') + (b.refs.length ? `<h1>${esc(b.heading)}</h1>` + b.refs.map(hang).join('') : '');
}
function toPlain(b) { const t = rs => rs.map(r => r.note ? `[${r.note}]` : r.s).join(''); return [...b.blocks.map(x => x.h ? x.text : t(x.c)), ...(b.notes.length ? [b.notesHeading, ...b.notes.map((n, i) => `${i + 1}. ${t(n)}`)] : []), ...(b.refs.length ? [b.heading, ...b.refs.map(t)] : [])].join('\n\n'); }
async function toDocx(b) {
  await loadScript('vendor/docx.umd.js'); const D = window.docx, run = r => r.note ? new D.FootnoteReferenceRun(r.note) : r.s.split('\n').map((s, i) => new D.TextRun({ text: s, bold: !!r.b, italics: !!r.i, ...(i && { break: 1 }) })), H = (t, l) => new D.Paragraph({ text: t, heading: D.HeadingLevel['HEADING_' + l], keepNext: true }), para = (c, o) => new D.Paragraph({ children: c.flatMap(run), spacing: { after: 160 }, ...o });
  const children = [...b.blocks.map(x => x.h ? H(x.text, x.h) : para(x.c, x.q ? { indent: { left: 720 } } : {})), ...(b.refs.length ? [H(b.heading, 1), ...b.refs.map(r => para(r, { indent: { left: 720, hanging: 720 } }))] : [])];
  return D.Packer.toBlob(new D.Document({ creator: '', lastModifiedBy: '', styles: { default: { document: { run: { font: 'Calibri', size: 22 } } } }, footnotes: Object.fromEntries(b.notes.map((n, i) => [i + 1, { children: [new D.Paragraph({ children: n.flatMap(run) })] }])), sections: [{ children }] }));
}
const SAYS = {
  ai: p => L`${p.s.title} began with an AI draft. Wikipedia has rules about AI-written text, so check them and rewrite it in your own words.`,
  gone: () => L`A citation points to a document that was removed.`, unset: p => L`${p.d.name}: add its source details, or it will not be in the references.`, missing: p => L`${p.d.name}: still missing ${fieldList(p.fields)}.`, pages: p => L`${p.d.name}: check the page numbers. Write the number printed on the PDF’s first page in its details.`,
  own: p => L`${p.d.name}: Wikipedia does not accept unpublished material as a source. Find a published one, or leave this out.`, nocite: p => L`No citation in ${p.s.title}: “${p.text}…”`, long: p => L`Long quote in ${p.s.title} (${plural(p.n, 'word')}). Wikipedia prefers your own words with short quotes: “${p.text}…”`,
};
async function copyDialog() {
  const wiki = style() === 'wiki', box = h('div', { class: 'stack' }); let all = true, noted = false;
  const draw = () => {
    const ss = all ? sections() : [current()], out = wiki ? null : C.build(P(), ss, style(), textLang()), text = wiki ? C.wikitext(P(), ss, textLang()) : '', ps = C.problems(P(), ss, style(), textLang()), use = aiUse(P(), ss);
    if (wiki) ps.unshift(...ss.filter(s => s.ai).map(s => ({ k: 'ai', s }))); if (out && use && noted) out.blocks.push({ h: 1, text: L`Use of AI` }, { c: [{ s: use }] });
    const copy = guard(async () => { if (wiki) await navigator.clipboard.writeText(text); else await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([toHtml(out)], { type: 'text/html' }), 'text/plain': new Blob([toPlain(out)], { type: 'text/plain' }) })]); toast(wiki ? L`Copied. Paste it in Wikipedia’s source editor.` : L`Copied. Paste it in Word.`); });
    const view = wiki ? h('textarea', { class: 'wikitext', readonly: true, rows: 12, value: text, 'aria-label': L`Wikitext` }) : h('div', { class: 'preview' }); if (!wiki) view.append(...new DOMParser().parseFromString(toHtml(out), 'text/html').body.childNodes);
    fill(box, ps.length > 0 && h('div', { class: 'checks' }, h('b', {}, L`Worth checking first`), h('ul', {}, ps.slice(0, 40).map(p => h('li', {}, SAYS[p.k](p), p.d && p.k !== 'own' && [' ', h('button', { class: 'link', type: 'button', onclick: guard(async () => { if (await sourceDialog(p.d)) draw(); }) }, L`Fix`)])))), use && h('div', { class: 'aibox' }, h('p', {}, h('b', {}, L`Use of AI`), ' ', use), !wiki && check(L`Add this note to the text`, noted, v => { noted = v; draw(); })), view,
      h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'button', onclick: copy }, wiki ? L`Copy as wikitext` : L`Copy for Word`), !wiki && h('button', { class: 'btn', type: 'button', onclick: e => busy(e.currentTarget, L`Preparing…`, async () => download(await toDocx(out), `${safeName(P().name)} ${now()}.docx`)) }, L`Download as Word file`)),
      style() === 'notes' && h('p', { class: 'small' }, L`The Word file has real footnotes. Copying puts them as a numbered list at the end.`), wiki && h('p', { class: 'small' }, L`If your first section is called Introduction or Lead, it goes at the top without a heading. Use the preview on Wikipedia before you publish.`));
  };
  draw(); await dialog({ title: L`Your draft`, wide: true, ok: null, cancel: L`Close`, body: [field(L`What to take`, select([['all', L`Everything, in order`], ['one', L`Only “${current().title}”`]], 'all', v => { all = v === 'all'; draw(); })), box] });
}
