import { h, fill, add, clean, plural, cmp, fmtTime, pickFiles, download, safeName, locate, uid } from './util.js';
import { store, canUseFolders } from './store.js';
import { Viewer } from './viewer.js';
import { toast, fail, guard, dialog, confirmBox, prompt, field, check, select, busy } from './ui.js';
import { ACCEPT, isSheet, importFile, readSheet, guessColumns, sheetDocs, transcriptFrom } from './importers.js';
import { initTips } from './charts.js';
import { offlineNote, startOffline } from './offline.js';
import { ai, MODELS, suggestTags, summarizeDoc, roughCost } from './ai.js';
import { tagsView, quotesView, statsView, reportView, exportDialog, summaryBox } from './views.js';

const root = document.getElementById('app');
export const ui = { view: 'docs', docId: null, active: null, info: innerWidth > 1180, find: '', tagFind: '', suggestions: new Map(), filter: {}, stats: { tab: 'counts' } };
let body, viewer, statusEl, undoBtn, redoBtn, sideDocs, sideTags, infoEl, pop, center;

/* ---------- home ---------- */
async function home() {
  document.title = 'Tagbook'; closePop(); viewer?.close(); const recents = await store.recents();
  const open = guard(async r => { r.kind === 'folder' ? await store.openFolder(r.handle) : await store.openBrowser(r.id); start(); });
  fill(root, h('div', { class: 'home' }, h('main', {},
    h('div', {}, h('div', { class: 'brand', style: { marginBottom: '20px' } }, h('span', { class: 'mark' }), 'Tagbook'), h('h1', {}, 'Highlight, tag and make sense of your material'),
      h('p', { class: 'lead' }, 'Interviews, articles, survey answers, images and recordings. Your documents stay in the folder you choose. Nothing is uploaded to Tagbook.')),
    h('div', { class: 'row' }, recents[0] && h('button', { class: 'btn primary', onclick: () => open(recents[0]) }, `Continue “${recents[0].name}”`), h('button', { class: recents[0] ? 'btn' : 'btn primary', onclick: guard(newProject) }, 'New project'), canUseFolders && h('button', { class: 'btn', onclick: guard(async () => { await store.openFolder(await window.showDirectoryPicker({ mode: 'readwrite' })); start(); }) }, 'Open project folder'),
      h('button', { class: 'btn', onclick: guard(openCopy) }, 'Open a copy (.zip)'), h('button', { class: 'btn quiet', onclick: guard(sample) }, 'Try it with a sample project')),
    !canUseFolders && h('p', { class: 'small' }, 'This browser can only keep projects inside itself. To save in a folder, or one synced by Google Drive, OneDrive or Dropbox, use Chrome or Edge on a computer.'),
    recents.length > 0 && h('div', { class: 'stack' }, h('h3', {}, 'Recent projects'), h('div', {}, recents.map(r => h('div', { class: 'recent' }, h('button', { class: 'open', onclick: () => open(r) }, h('b', {}, r.name), h('span', { class: 'small' }, `${r.kind === 'folder' ? 'Folder: ' + r.label : 'Stored in this browser'}, ${plural(r.docs || 0, 'document')}, opened ${new Date(r.at).toLocaleDateString()}`)),
      h('button', { class: 'btn quiet', onclick: guard(async () => {
        if (r.kind === 'folder') { await store.forget(r.id); return home(); }
        if (await confirmBox('Delete this project?', `“${r.name}” is stored only in this browser. Deleting it removes its documents, highlights and tags for good.`, 'Delete project')) { await store.deleteBrowserProject(r.id); home(); }
      }) }, r.kind === 'folder' ? 'Remove from list' : 'Delete'))))), guide())));
}
const step = (title, ...text) => h('li', {}, h('b', {}, title), h('p', {}, ...text)), b = t => h('b', {}, t);
const drop = (title, hint, ...inside) => h('details', {}, h('summary', {}, h('b', {}, title), h('span', { class: 'small' }, hint)), ...inside);
const guide = () => h('section', { class: 'guide', 'aria-label': 'Help' }, drop('How it works', 'Five steps, from adding files to getting results',
  h('ol', {}, step('Start a project', 'Choose ', b('New project'), ', name it, and pick where to keep it. To look around first, open the sample project.'),
    step('Add your files', 'Word, PDF, text, spreadsheets, images, audio and video. Choose ', b('Add files'), ' or drop them on the page.'),
    step('Highlight and tag', 'Select any passage and type a tag, such as Cost or Family. Use the same tag wherever that idea comes up.'),
    step('Get results', 'See your tags counted and compared in ', b('Stats'), '. Then export to Excel or download a Word report.'),
    step('Come back any time', 'Your work saves as you go. Open this link again in the same browser and choose ', b('Continue'), '.'))),
  drop('Good to know', 'Works offline, keeps your work private, saves as you go',
  h('dl', {}, h('dt', {}, 'It works offline'), h('dd', {}, 'Open this link once with internet. After that it opens without a connection. Only AI help needs one.'),
    h('dt', {}, 'Your projects are private'), h('dd', {}, 'Sharing this link shares the program, not your work. To send someone a project, open it and choose ', b('Share'), ', then ', b('Save a copy'), '.'),
    h('dt', {}, 'Keep a backup'), h('dd', {}, 'A project stored in this browser is lost if the browser’s site data is cleared. Save a copy now and then, or keep the project in a folder.'))), offlineNote);
async function placeDialog(title, ok, withName, name = '') {
  const n = h('input', { value: name, placeholder: 'For example, Patient interviews 2027' }), me = h('input', { value: store.me, placeholder: 'For example, Ana' });
  const radio = (v, t, help, on, off) => { const i = h('input', { type: 'radio', name: 'place', value: v, checked: on, disabled: off }); return h('label', { class: 'check' }, i, h('span', {}, t, h('span', { class: 'small', style: { display: 'block' } }, help))); };
  const box = h('div', { class: 'stack' }, h('h3', {}, 'Where should it be saved?'),
    radio('folder', 'A folder on this computer', canUseFolders ? 'Choose an empty folder. Pick one inside Google Drive, OneDrive or Dropbox to have it synced to your cloud.' : 'Needs Chrome or Edge on a computer.', canUseFolders, !canUseFolders),
    radio('browser', 'Inside this browser', 'Quick to start, but clearing your browsing data erases it. Save copies often.', !canUseFolders));
  return dialog({ title, ok, body: [withName && field('Project name', n), field('Your name', me, 'Marks your highlights, so work from several people can be compared.'), box],
    check: () => withName && !n.value.trim() ? 'Give the project a name.' : !me.value.trim() ? 'Add your name.' : '', read: () => ({ name: n.value.trim(), me: me.value, folder: box.querySelector('input:checked').value === 'folder' }) });
}
const pickPlace = r => r.folder ? window.showDirectoryPicker({ mode: 'readwrite' }) : null;
async function newProject() { const r = await placeDialog('New project', 'Create project', true); if (!r) return; store.setMe(r.me); await store.create(r.name, await pickPlace(r)); start(); }
async function openCopy() { const [f] = await pickFiles({ accept: '.zip' }); if (!f) return; const r = await placeDialog('Open a copy', 'Open copy', false); if (!r) return; store.setMe(r.me); await store.importZip(f, await pickPlace(r)); start(); }
async function sample() { if (!store.me) store.setMe('Me'); const { makeSample } = await import('./sample.js'); await makeSample(store); start(); }

/* ---------- shell ---------- */
function start() {
  Object.assign(ui, { view: 'docs', docId: store.project.docs[0]?.id || null, active: null, filter: {}, stats: { tab: 'counts' } }); ui.suggestions.clear(); shell();
}
const TABS = [['docs', 'Documents'], ['tags', 'Tags'], ['quotes', 'Highlights'], ['stats', 'Stats'], ['report', 'Summary and report']];
function shell() {
  document.title = `${store.project.name} – Tagbook`; closePop(); viewer?.close(); viewer = null;
  statusEl = h('span', { class: 'status' }); body = h('div', { class: 'view' });
  undoBtn = h('button', { class: 'btn quiet', title: 'Undo (Ctrl+Z)', onclick: () => store.undo() }, 'Undo'); redoBtn = h('button', { class: 'btn quiet', title: 'Redo (Ctrl+Y)', onclick: () => store.redo() }, 'Redo');
  fill(root, h('div', { class: 'bar' }, h('button', { class: 'btn quiet', title: 'All projects', 'aria-label': 'All projects', onclick: guard(async () => { await store.close(); home(); }) }, h('span', { class: 'mark' })), h('span', { class: 'title', title: store.project.name }, store.project.name),
    h('div', { class: 'tabs', role: 'tablist' }, TABS.map(([id, t]) => h('button', { role: 'tab', 'data-tab': id, onclick: () => go(id) }, t))), h('span', { class: 'grow' }), statusEl, undoBtn, redoBtn,
    h('button', { class: 'btn', onclick: () => exportDialog() }, 'Export to Excel'), h('button', { class: 'btn quiet', onclick: guard(shareDialog) }, 'Share'), h('button', { class: 'btn quiet', onclick: guard(settings) }, 'Settings')), body);
  status(); go(ui.view);
}
function status() {
  if (!statusEl) return; const s = store.status; statusEl.className = 'status ' + s;
  fill(statusEl, s === 'saved' ? 'Saved' : s === 'conflict' ? h('button', { class: 'link', onclick: conflict }, 'Changed elsewhere') : s === 'error' ? 'Not saved, retrying' : 'Saving…'); statusEl.title = s === 'error' ? store.error?.message || '' : store.place ? `${store.place.kind === 'folder' ? 'Folder: ' : ''}${store.place.label}` : '';
  if (undoBtn) { undoBtn.disabled = !store.undoStack.length; redoBtn.disabled = !store.redoStack.length; }
}
async function conflict() {
  const r = await dialog({ title: 'This project was changed somewhere else', body: [h('p', {}, 'Another tab, computer or person saved this project after you opened it. Choose which version to keep.'), h('label', { class: 'check' }, h('input', { type: 'radio', name: 'c', value: 'theirs', checked: true }), h('span', {}, 'Load the other version. Your unsaved changes in this tab are lost.')), h('label', { class: 'check' }, h('input', { type: 'radio', name: 'c', value: 'mine' }), h('span', {}, 'Keep my version. The other one is kept as the backup file.'))], ok: 'Continue', cancel: 'Decide later', read: () => document.querySelector('input[name=c]:checked').value });
  if (r === 'mine') await store.overwrite(); else if (r === 'theirs') await store.reload();
}
export function go(view, opts = {}) {
  closePop(); if (view !== 'docs') { viewer?.close(); viewer = null; } ui.view = view; Object.assign(ui, opts);
  for (const b of root.querySelectorAll('[data-tab]')) b.setAttribute('aria-selected', b.dataset.tab === view);
  body.scrollTop = 0; ({ docs: docsView, tags: tagsView, quotes: quotesView, stats: statsView, report: reportView })[view](body);
}
export async function jump(ref) { // to a highlight, or to a cited place in a document
  const q = ref.quoteId ? store.quote(ref.quoteId) : null, docId = q ? q.docId : ref.docId; if (!store.doc(docId)) return toast('That passage is no longer in the project.');
  const target = q || { type: 'text', start: ref.start, end: ref.end };
  if (ui.view !== 'docs') go('docs', { docId, active: q?.id || null }); else if (ui.docId !== docId) openDoc(docId, q?.id);
  await viewer.ready; ui.active = q?.id || null; paint(q ? null : target); viewer.reveal(target);
}

store.on(what => {
  if (what === 'status') return status(); if (!store.project || !body?.isConnected) return;
  if (what === 'conflict') return conflict(); if (what === 'project') return shell();
  status(); if (ui.view === 'docs') { if (ui.docId && !store.doc(ui.docId)) return openDoc(store.project.docs[0]?.id || null); drawSide(); drawInfo(); paint(); } else if (what === 'data' && !body.contains(document.activeElement?.closest('input,textarea,select'))) refresh();
});
export const refresh = () => { const y = body.scrollTop; ({ tags: tagsView, quotes: quotesView, stats: statsView, report: reportView })[ui.view]?.(body); body.scrollTop = y; };

/* ---------- documents ---------- */
function docsView(el) {
  sideDocs = h('div', { class: 'scroll' }); sideTags = h('div', { class: 'scroll' }); infoEl = h('aside', { class: 'side info' }); center = h('div', { class: 'center' });
  const f1 = h('input', { type: 'search', placeholder: 'Find a document', value: ui.find, oninput: e => { ui.find = e.target.value; drawSide(); } });
  fill(el, h('div', { class: 'work' }, h('nav', { class: 'side' }, h('section', {}, h('header', {}, h('h3', {}, 'Documents'), h('button', { class: 'btn', onclick: guard(() => addFiles()) }, 'Add files')), store.project.docs.length > 8 && h('div', { class: 'find' }, f1), sideDocs),
    h('section', {}, h('header', {}, h('h3', {}, 'Tags'), h('button', { class: 'btn quiet', onclick: guard(newTag) }, 'New tag')), sideTags)), center, infoEl));
  drawSide(); openDoc(ui.docId, ui.active);
}
const KIND = { text: 'TEXT', pdf: 'PDF', image: 'IMG', audio: 'AUD', video: 'VID' };
function drawSide() {
  const p = store.project, n = new Map(); for (const q of p.quotes) n.set(q.docId, (n.get(q.docId) || 0) + 1);
  const row = d => h('button', { class: 'item' + (d.id === ui.docId ? ' on' : ''), title: d.name, onclick: () => openDoc(d.id) }, h('span', { class: 'k' }, KIND[d.kind]), h('span', { class: 't' }, d.name), h('span', { class: 'n' }, n.get(d.id) || ''));
  const list = p.docs.filter(d => d.name.toLowerCase().includes(ui.find.toLowerCase())), groups = new Map(), y = sideDocs.scrollTop, opened = new Set([...sideDocs.querySelectorAll('details[open]')].map(x => x.dataset.g));
  for (const d of list) if (d.group) (groups.get(d.group) || groups.set(d.group, []).get(d.group)).push(d);
  fill(sideDocs, list.filter(d => !d.group).sort((a, b) => cmp(a.name, b.name)).map(row), [...groups].map(([g, ds]) => h('details', { class: 'group', 'data-g': g, open: opened.has(g) || !!ui.find || ds.some(d => d.id === ui.docId) }, h('summary', {}, `${g} (${ds.length})`), ds.map(row))), !p.docs.length && h('p', { class: 'empty small' }, 'Add files, or drop them anywhere on this page.')); sideDocs.scrollTop = y;
  const c = new Map(); for (const q of p.quotes) if (q.docId === ui.docId) for (const t of q.tags) c.set(t, (c.get(t) || 0) + 1);
  fill(sideTags, store.tree().map(({ tag, depth }) => h('button', { class: 'item', title: tag.definition || 'Show highlights with this tag', style: { paddingLeft: 8 + depth * 16 + 'px' }, onclick: () => go('quotes', { filter: { tags: [tag.id] } }) }, h('span', { class: 'dot', style: { '--c': tag.color } }), h('span', { class: 't' }, tag.name), h('span', { class: 'n' }, c.get(tag.id) || ''))), !p.tags.length && h('p', { class: 'empty small' }, 'Tags appear here as you make them.'));
}
async function newTag() { const n = await prompt('New tag', 'Tag name', '', { ok: 'Create tag', help: 'Type “Barriers / Cost” to put Cost under Barriers.' }); if (n) store.edit(() => store.makeTag(n)); }

function openDoc(id, active = null) {
  closePop(); ui.docId = id; ui.active = active; const d = store.doc(id); drawSide(); drawInfo(); viewer?.close(); viewer = null;
  if (!d) {
    fill(center, h('div', { class: 'empty', style: { margin: 'auto' } }, h('h2', { style: { color: 'var(--ink)', marginBottom: '8px' } }, 'Add your first documents'), h('p', { style: { marginBottom: '16px' } }, 'Word, PDF, text, spreadsheets, images, audio and video all work. Then select any passage to tag it.'), h('button', { class: 'btn primary', onclick: guard(() => addFiles()) }, 'Add files'))); return;
  }
  const host = h('div', { class: 'host' }), regionBtn = d.kind === 'pdf' && h('button', { class: 'btn', title: 'Draw a box around a figure or table', onclick: () => { viewer.regionMode = !viewer.regionMode; mode(); } }, 'Select region');
  const mode = () => { host.classList.toggle('regions', viewer.regionMode); regionBtn && regionBtn.classList.toggle('on', viewer.regionMode); };
  const media = d.kind === 'audio' || d.kind === 'video';
  fill(center, h('div', { class: 'docbar' }, h('h2', { title: d.name }, d.name), d.kind === 'pdf' && [h('button', { class: 'btn quiet', 'aria-label': 'Zoom out', onclick: () => viewer.setZoom(viewer.zoom / 1.2) }, '−'), h('button', { class: 'btn quiet', 'aria-label': 'Zoom in', onclick: () => viewer.setZoom(viewer.zoom * 1.2) }, '+'), h('button', { class: 'btn quiet', title: 'Show the full page width', onclick: () => viewer.setZoom(1) }, 'Fit'), regionBtn],
    media && h('button', { class: 'btn', onclick: guard(() => addTranscript(d)) }, d.text ? 'Replace transcript' : 'Add transcript'),
    store.project.aiEnabled && d.text && h('button', { class: 'btn', onclick: e => suggest(e.currentTarget, d) }, 'Suggest tags with AI'),
    h('button', { class: 'btn quiet' + (ui.info ? ' on' : ''), onclick: e => { ui.info = !ui.info; e.currentTarget.classList.toggle('on', ui.info); drawInfo(); } }, 'Details')), host);
  viewer = new Viewer(host, {
    look: q => { const tags = q.tags.map(t => store.tag(t)).filter(Boolean); return { tags, color: tags[0]?.color || '#8a9a96', star: q.star, note: q.comment }; },
    select: (sel, rect) => { ui.active = null; paint(sel); openPop({ sel, rect }); }, pick: (qid, rect) => { ui.active = qid; paint(); openPop({ id: qid, rect }); }, none: () => { closePop(); if (ui.active) { ui.active = null; paint(); } },
  });
  viewer.regionMode = d.kind === 'image' || !!d.scanned; viewer.quotes = store.project.quotes.filter(q => q.docId === id); viewer.active = active;
  viewer.ready = viewer.open(d, () => store.place.getFile(d.file)).catch(fail); mode();
}
function paint(pending) { viewer?.show(store.project.quotes.filter(q => q.docId === ui.docId), ui.active, pending || null); }

/* ---------- tag popover: used for new selections and for existing highlights ---------- */
function closePop() { if (!pop) return; const p = pop; pop = null; p.commit?.(); p.el.remove(); if (viewer?.pending) paint(); }
function openPop({ sel, id, rect }) {
  closePop(); const el = h('div', { class: 'pop', role: 'dialog', 'aria-label': 'Tag this highlight' }), input = h('input', { placeholder: 'Type a tag, then Enter', 'aria-label': 'Tag', autocomplete: 'off' });
  const chips = h('div', { class: 'chips' }), opts = h('div', { class: 'opts' }), foot = h('div', { class: 'row' }); let cur = 0, shown = [], note = null;
  const q = () => id && store.quote(id);
  const make = () => { if (!q()) { id = uid('q'); store.project.quotes.push({ id, docId: ui.docId, ...sel, tags: [], comment: '', star: false, coder: store.me, created: new Date().toISOString() }); ui.active = id; } return q(); };
  const toggle = name => { store.edit(() => { const t = typeof name === 'string' ? store.makeTag(name) : name, k = make(), i = k.tags.indexOf(t.id); if (i >= 0) k.tags.splice(i, 1); else { k.tags.push(t.id); recent(t.id); } }); input.value = ''; cur = 0; draw(); input.focus(); };
  const draw = () => {
    const k = q(), f = input.value.trim().toLowerCase(), has = new Set(k?.tags); if (id && !k) return closePop();
    fill(chips, (k?.tags || []).map(t => { const g = store.tag(t); return g && h('span', { class: 'chip', style: { '--c': g.color } }, g.name, h('button', { 'aria-label': `Remove ${g.name}`, onclick: () => toggle(g) }, '×')); })); chips.hidden = !k?.tags.length;
    let list = store.tree().map(x => ({ ...x, path: store.path(x.tag.id) }));
    if (f) list = list.filter(x => x.path.toLowerCase().includes(f)).sort((a, b) => (b.tag.name.toLowerCase().startsWith(f) - a.tag.name.toLowerCase().startsWith(f))); else list.sort((a, b) => rank(a.tag.id) - rank(b.tag.id));
    shown = list.map(x => ({ tag: x.tag, label: x.path })); if (f && !store.project.tags.some(t => t.name.toLowerCase() === f || store.path(t.id).toLowerCase() === f)) shown.push({ create: input.value.trim(), label: `Create “${input.value.trim()}”` });
    cur = Math.min(cur, Math.max(0, shown.length - 1));
    fill(opts, shown.map((o, i) => h('button', { class: 'item' + (i === cur && f ? ' cur' : ''), title: o.tag?.definition || '', onclick: () => toggle(o.create || o.tag) }, o.tag ? h('span', { class: 'dot', style: { '--c': o.tag.color } }) : h('span', {}, '+'), h('span', { class: 't' }, o.label), h('span', { class: 'n' }, o.tag && has.has(o.tag.id) ? '✓' : !f && i < 9 ? h('kbd', {}, i + 1) : ''))), !shown.length && h('p', { class: 'small', style: { padding: '6px' } }, 'Type a name to make your first tag.'));
    fill(foot, h('button', { class: 'btn quiet' + (k?.star ? ' on' : ''), title: 'Key quotes can go straight into your report', onclick: () => { store.edit(() => { const z = make(); z.star = !z.star; }); draw(); } }, k?.star ? '★ Key quote' : '☆ Key quote'), k ? h('button', { class: 'btn quiet danger', onclick: () => { store.edit(p => { p.quotes = p.quotes.filter(x => x.id !== id); }); ui.active = null; closePop(); toast('Highlight deleted.', { action: 'Undo', onAction: () => store.undo() }); } }, 'Delete') : h('button', { class: 'btn quiet', onclick: () => { store.edit(make); draw(); } }, 'No tag'));
    if (k && !note) { note = h('textarea', { placeholder: 'Comment', 'aria-label': 'Comment', value: k.comment || '' }); foot.before(note); }
    if (k && store.coders().length > 1) foot.append(h('span', { class: 'small' }, `by ${k.coder}`));
  };
  input.oninput = () => { cur = 0; draw(); };
  input.onkeydown = e => {
    if (e.key === 'Enter') { e.preventDefault(); if (input.value.trim() && shown[cur]) toggle(shown[cur].create || shown[cur].tag); else if (!input.value.trim()) closePop(); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); cur = Math.max(0, Math.min(shown.length - 1, cur + (e.key === 'ArrowDown' ? 1 : -1))); draw(); opts.children[cur]?.scrollIntoView({ block: 'nearest' }); }
    else if (/^[1-9]$/.test(e.key) && !input.value && shown[e.key - 1]) { e.preventDefault(); toggle(shown[e.key - 1].tag); }
  };
  el.onkeydown = e => { if (e.key === 'Escape') { e.stopPropagation(); closePop(); } };
  add(el, [h('q', {}, sel ? clean(sel.text) || (sel.type === 'time' ? `Clip ${fmtTime(sel.start)}–${fmtTime(sel.end)}` : 'Selected region') : clean(q()?.text) || (q()?.type === 'time' ? `Clip ${fmtTime(q().start)}–${fmtTime(q().end)}` : 'Selected region')), chips, input, opts, foot]);
  document.body.append(el); pop = { el, commit: () => { const k = q(); if (note && k && k.comment !== note.value.trim()) store.edit(() => { k.comment = note.value.trim(); }); } }; draw();
  const w = 300, ht = Math.min(440, innerHeight * .9); el.style.left = Math.max(8, Math.min(innerWidth - w - 8, rect.left)) + 'px';
  const below = innerHeight - rect.bottom; if (below > Math.min(ht, el.offsetHeight + 90) || below > rect.top) { el.style.top = Math.min(rect.bottom + 8, innerHeight - 200) + 'px'; el.style.maxHeight = innerHeight - Math.min(rect.bottom + 8, innerHeight - 200) - 8 + 'px'; } else { el.style.bottom = innerHeight - rect.top + 8 + 'px'; el.style.maxHeight = rect.top - 16 + 'px'; }
  input.focus({ preventScroll: true });
}
const recents = []; const recent = id => { const i = recents.indexOf(id); if (i < 0) { recents.push(id); if (recents.length > 9) recents.shift(); } }; // number keys stay put while you work
const rank = id => { const i = recents.indexOf(id); return i < 0 ? 99 : i; };
document.addEventListener('mousedown', e => { if (pop && !pop.el.contains(e.target) && !e.target.closest('.mcard,.seg,dialog,#toasts')) { closePop(); } });
document.addEventListener('keydown', e => {
  if (!store.project || e.target.closest?.('input,textarea,select,dialog')) return; const k = e.key.toLowerCase();
  if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); closePop(); e.shiftKey ? store.redo() : store.undo(); } else if ((e.ctrlKey || e.metaKey) && k === 'y') { e.preventDefault(); closePop(); store.redo(); }
  else if (viewer?.media && !e.ctrlKey && !e.metaKey && !e.altKey) { const m = viewer.media; if (k === 'i') viewer.markStart(); else if (k === 'o') viewer.markEnd(); else if (k === 'k') m.paused ? m.play() : m.pause(); else if (k === 'j') m.currentTime -= 5; else if (k === 'l') m.currentTime += 5; }
});

/* ---------- details panel ---------- */
function drawInfo() {
  if (!infoEl) return; const d = store.doc(ui.docId); infoEl.hidden = !ui.info || !d; infoEl.parentElement?.classList.toggle('noinfo', infoEl.hidden); if (infoEl.hidden || infoEl.contains(document.activeElement) && document.activeElement.matches('input,textarea')) return;
  const s = ui.suggestions.get(d.id), attrs = store.attrNames();
  const attrRow = a => h('label', { class: 'row' }, h('span', { style: { width: '96px', overflowWrap: 'anywhere' } }, a), h('input', { class: 'grow', value: d.attrs[a] || '', list: null, onchange: e => store.edit(() => { const v = e.target.value.trim(); v ? d.attrs[a] = v : delete d.attrs[a]; }, { undo: false }) }));
  fill(infoEl, s && suggestionBox(d, s), h('div', { class: 'stack' }, h('h3', {}, 'Details'), attrs.length ? attrs.map(attrRow) : h('p', { class: 'small' }, 'Add details such as age, site or role to compare groups in Stats.'),
      h('div', { class: 'row' }, h('button', { class: 'btn', onclick: guard(async () => { const n = await prompt('New detail', 'Detail name', '', { ok: 'Add', help: 'For example, Age, Site or Role. Every document can have its own value.' }); if (n) { store.edit(() => { d.attrs[n] ??= ''; }, { undo: false }); drawInfo(); } }) }, 'Add detail'), attrs.length > 0 && h('button', { class: 'btn quiet', onclick: guard(detailsTable) }, 'Edit as table'))),
    summaryBox({ title: 'Summary', item: d, scope: 'doc', ai: d.text ? { chars: d.text.length, run: sig => summarizeDoc(d, sig) } : null, quotes: () => store.project.quotes.filter(q => q.docId === d.id) }),
    h('div', { class: 'stack' }, h('h3', {}, 'Notes'), h('textarea', { 'aria-label': 'Notes', placeholder: 'Your thoughts about this document', value: d.notes || '', onchange: e => store.edit(() => { d.notes = e.target.value; }, { undo: false }) })),
    h('div', { class: 'row' }, h('button', { class: 'btn quiet', onclick: guard(async () => { const n = await prompt('Rename document', 'Name', d.name); if (n) { store.edit(() => { d.name = n; }, { undo: false }); openDoc(d.id); } }) }, 'Rename'), h('button', { class: 'btn quiet danger', onclick: guard(async () => { const n = store.project.quotes.filter(q => q.docId === d.id).length; if (await confirmBox('Remove this document?', `This removes “${d.name}”${n ? ` and its ${plural(n, 'highlight')}` : ''} from the project, including Tagbook’s copy of the file. It cannot be undone.`, 'Remove document')) await store.removeDoc(d); }) }, 'Remove')));
}
async function detailsTable() {
  const attrs = store.attrNames(), p = store.project, ins = p.docs.map(d => attrs.map(a => h('input', { value: d.attrs[a] || '', 'aria-label': `${a} for ${d.name}` })));
  const ok = await dialog({ title: 'Document details', wide: true, ok: 'Save', body: h('div', { class: 'tablewrap' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Document'), attrs.map(a => h('th', {}, a)))), h('tbody', {}, p.docs.map((d, i) => h('tr', {}, h('td', {}, d.name), ins[i].map(x => h('td', {}, x))))))) });
  if (ok) { store.edit(() => p.docs.forEach((d, i) => attrs.forEach((a, j) => { const v = ins[i][j].value.trim(); v ? d.attrs[a] = v : delete d.attrs[a]; })), { undo: false }); drawInfo(); }
}

/* ---------- AI tag suggestions ---------- */
async function suggest(btn, d) {
  if (!ai.key()) return settings();
  await busy(btn, 'Reading the document…', async () => {
    const r = await suggestTags(store, d); ui.suggestions.set(d.id, r.suggestions); ui.info = true; if (ui.docId === d.id) drawInfo();
    toast(r.suggestions.length ? `${plural(r.suggestions.length, 'suggestion')} to review. Cost about $${r.cost.toFixed(3)}.${r.lost ? ` ${plural(r.lost, 'passage')} left out because the wording did not match the document.` : ''}` : 'No suggestions for this document.');
  });
}
function suggestionBox(d, list) {
  const drop = s => { list.splice(list.indexOf(s), 1); if (!list.length) ui.suggestions.delete(d.id); };
  const accept = s => { const k = s.tags.map(t => store.makeTag(t).id); store.project.quotes.push({ id: uid('q'), docId: d.id, type: 'text', start: s.start, end: s.end, text: s.text, tags: [...new Set(k)], comment: '', star: false, coder: store.me, created: new Date().toISOString(), suggested: true }); };
  return h('div', { class: 'stack' }, h('div', { class: 'row' }, h('h3', { class: 'grow' }, `AI suggestions (${list.length})`), h('button', { class: 'btn quiet', onclick: () => { ui.suggestions.delete(d.id); drawInfo(); paint(); } }, 'Dismiss all')), list.map(s => h('div', { class: 'sugg' }, h('blockquote', { onclick: () => { const t = { type: 'text', start: s.start, end: s.end }; paint(t); viewer.reveal(t); }, title: 'Show in the document' }, clean(s.text).slice(0, 220) + (s.text.length > 220 ? '…' : '')),
    h('div', { class: 'row', style: { gap: '4px' } }, s.tags.map(t => { const g = store.findTag(t); return h('span', { class: 'chip', style: { '--c': g?.color || '#8a9a96' } }, g ? g.name : `${t} (new)`, h('button', { 'aria-label': `Leave out ${t}`, onclick: () => { s.tags = s.tags.filter(x => x !== t); if (!s.tags.length) drop(s); drawInfo(); } }, '×')); })), h('p', { class: 'small' }, s.reason),
    h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => { drop(s); store.edit(() => accept(s)); } }, 'Accept'), h('button', { class: 'btn quiet', onclick: () => { drop(s); drawInfo(); } }, 'Reject')))));
}

/* ---------- adding files ---------- */
async function addFiles(files) {
  files ||= await pickFiles({ accept: ACCEPT, multiple: true }); if (!files.length) return; const added = [], bad = [], notes = [], t = toast(`Adding ${plural(files.length, 'file')}…`, { ms: 1e7 });
  try {
    for (const f of files) {
      try {
        if (isSheet(f)) { const ds = await sheetDialog(f); if (ds) for (const d of ds) added.push(await store.addDoc(d)); continue; }
        const r = await importFile(f); added.push(await store.addDoc(r.doc, r.blob)); if (r.note) notes.push(r.note);
      } catch (e) { console.error(e); bad.push(`${f.name}: ${e.name === 'QuotaExceededError' ? 'There is not enough space left to store it.' : e.message}`); }
    }
  } finally { t.remove(); }
  if (added.length) { store.touch(); store.remember(); if (ui.view === 'docs') { docsView(body); openDoc(added[0].id); } else go('docs', { docId: added[0].id }); toast(`${plural(added.length, 'document')} added.`); }
  notes.forEach(n => toast(n, { ms: 10000 })); if (bad.length) toast(`Not added. ${bad.join(' ')}`, { bad: true });
}
async function sheetDialog(f) {
  const sheets = await readSheet(f); if (!sheets.length || !sheets.some(s => s.rows.length)) throw new Error('It has no rows.'); let s = sheets.find(x => x.rows.length), roles, name; const box = h('div', { class: 'stack' });
  const draw = () => { roles = guessColumns(s); name = -1; const names = select([['-1', `Number them (${f.name.replace(/\.[^.]+$/, '')} 1, 2, 3…)`], ...s.headers.map((x, i) => [i, x])], '-1', v => { name = +v; });
    fill(box, h('div', { class: 'tablewrap', style: { maxHeight: '300px' } }, h('table', { style: { width: '100%' } }, h('thead', {}, h('tr', {}, h('th', {}, 'Column'), h('th', {}, 'Example'), h('th', {}, 'Use as'))), h('tbody', {}, s.headers.map((x, i) => h('tr', {}, h('td', {}, x), h('td', { class: 'small' }, (s.rows.find(r => r[i])?.[i] || '').slice(0, 70)), h('td', {}, select([['text', 'Text to tag'], ['detail', 'Detail for comparing'], ['skip', 'Leave out']], roles[i], v => { roles[i] = v; }))))))), field('Name each document from', names)); };
  draw(); const ok = await dialog({ title: `Add ${f.name}`, wide: true, ok: 'Add rows', body: [h('p', { class: 'muted' }, 'Each row becomes its own document, so you can compare groups of respondents.'), sheets.length > 1 && field('Sheet', select(sheets.map((x, i) => [i, `${x.name} (${plural(x.rows.length, 'row')})`]), sheets.indexOf(s), v => { s = sheets[v]; draw(); })), box], check: () => roles.includes('text') ? '' : 'Mark at least one column as text to tag.' });
  if (!ok) return null; const ds = sheetDocs(s, roles, name, f.name.replace(/\.[^.]+$/, '')); if (!ds.length) throw new Error('No rows had any text to tag.'); return ds;
}
async function addTranscript(d) {
  const n = store.project.quotes.filter(q => q.docId === d.id && q.type === 'text').length; if (n && !await confirmBox('Replace the transcript?', `${plural(n, 'highlight')} on the current transcript will be deleted. Tagged clips stay.`, 'Replace transcript')) return;
  const [f] = await pickFiles({ accept: '.vtt,.srt,.docx,.txt,.rtf,.odt' }); if (!f) return; const t = await transcriptFrom(f); if (!t.text) throw new Error('No text was found in that file.');
  store.clearUndo(); store.edit(p => { p.quotes = p.quotes.filter(q => !(q.docId === d.id && q.type === 'text')); d.text = t.text; if (t.cues) d.cues = t.cues; else delete d.cues; }, { undo: false }); openDoc(d.id);
}
let dragDepth = 0; const files = e => store.project && [...(e.dataTransfer?.types || [])].includes('Files');
addEventListener('dragenter', e => { if (files(e)) { dragDepth++; document.body.classList.add('dropping'); } }); addEventListener('dragleave', e => { if (files(e) && --dragDepth <= 0) { dragDepth = 0; document.body.classList.remove('dropping'); } });
addEventListener('dragover', e => { if ([...(e.dataTransfer?.types || [])].includes('Files')) e.preventDefault(); }); addEventListener('drop', e => { if (![...(e.dataTransfer?.types || [])].includes('Files')) return; e.preventDefault(); dragDepth = 0; document.body.classList.remove('dropping'); if (store.project) guard(addFiles)([...e.dataTransfer.files]); });

/* ---------- sharing and settings ---------- */
async function shareDialog() {
  const save = h('button', { class: 'btn', type: 'button', onclick: e => busy(e.currentTarget, 'Preparing…', async () => { const { blob, missing } = await store.exportZip(); download(blob, `${safeName(store.project.name)} ${new Date().toISOString().slice(0, 10)}.zip`); if (missing.length) toast(`These files were missing and are not in the copy: ${missing.join(', ')}`, { bad: true }); }) }, 'Save a copy');
  const merge = h('button', { class: 'btn', type: 'button', onclick: e => { const b = e.currentTarget; pickFiles({ accept: '.zip' }).then(([f]) => f && busy(b, 'Adding…', async () => { const r = await store.mergeZip(f, me => prompt('Whose work is this?', 'Their name', '', { ok: 'Add their work', help: `Every highlight in that copy is marked “${me}”, the same name as yours.` })); if (r) { document.querySelector('dialog[open]')?.close(); shell(); toast(`Added ${plural(r.quotes, 'highlight')} by ${[...r.coders].join(', ')}${r.docs ? `, ${plural(r.docs, 'new document')}` : ''}${r.tags ? `, ${plural(r.tags, 'new tag')}` : ''}.`); } })); } }, 'Add another person’s work');
  await dialog({ title: 'Share this project', ok: null, cancel: 'Close', body: [h('div', { class: 'stack' }, h('h3', {}, 'Send a copy'), h('p', {}, 'Makes one .zip file with your documents, tags and highlights. It works as a backup, or someone else can open it on their own computer.'), h('div', {}, save)), h('div', { class: 'stack' }, h('h3', {}, 'Bring work back together'), h('p', {}, 'Adds the highlights from another person’s copy to yours, marked with their name. Then compare the two of you under Stats, Coder agreement.'), h('div', {}, merge))] });
}
export async function settings() {
  const p = store.project, name = h('input', { value: p.name }), me = h('input', { value: store.me }), key = h('input', { type: 'password', value: ai.key(), autocomplete: 'off', placeholder: 'sk-ant-…' }), model = select(MODELS.map(m => [m.id, m.name]), ai.model().id), keep = check('Remember the key on this computer', !!localStorage.tagbookKey, null, 'Otherwise it is forgotten when you close this tab. Leave it off on shared computers.');
  const more = h('div', { class: 'stack', hidden: !p.aiEnabled }, h('p', { class: 'small' }, 'You pay Anthropic directly for what you use, usually a few cents per document. The text you ask about is sent to Anthropic, which keeps it for a limited time under its API terms. Check your ethics approval before using it with participant data.'), field('Claude API key', key, h('span', {}, 'Create one at platform.claude.com. It stays in this browser and is never saved in the project.')), keep, field('Model', model));
  const on = check('Use AI in this project', p.aiEnabled, v => { more.hidden = !v; }, 'Adds buttons that draft summaries and suggest tags. You review everything. Off by default.');
  const r = await dialog({ title: 'Settings', ok: 'Save', body: [field('Project name', name), field('Your name', me, 'Used on highlights you make from now on.'), h('h3', {}, 'AI help'), on, more], check: () => !name.value.trim() || !me.value.trim() ? 'The names cannot be empty.' : '', read: () => true }); if (!r) return;
  store.setMe(me.value); ai.setKey(key.value.trim(), keep.input.checked); localStorage.tagbookModel = model.value; store.edit(() => { p.name = name.value.trim(); p.aiEnabled = on.input.checked; }, { undo: false }); store.remember(); shell();
}

initTips(); startOffline(() => !!root.querySelector('.home')); home().catch(e => { console.error(e); fill(root, h('p', { class: 'boot' }, 'Tagbook could not use this browser’s storage. Leave private browsing, or allow site data, then reload.')); });
if (location.hostname === 'localhost') window.tagbook = { store, ui, go, get viewer() { return viewer; } }; // for testing
