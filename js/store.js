// The open project, where it is saved, autosave, undo, sharing and merging.
import { uid, hash, safeName, debounce, loadScript } from './util.js';
import { tagPath } from './stats.js';
import { L } from './i18n.js';

const FILE = 'tagbook-project.json', BACKUP = 'tagbook-project.backup.json', DOCS = 'documents';
export const COLORS = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647', '#5b7083', '#9a6b3f', '#0097b2', '#b0bf1a'];

/* ---------- IndexedDB ---------- */
let dbp;
const db = () => dbp ||= new Promise((ok, no) => {
  const r = indexedDB.open('tagbook', 1);
  r.onupgradeneeded = () => { for (const s of ['projects', 'files', 'recents']) r.result.createObjectStore(s); };
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
async function idb(store, mode, fn) {
  const d = await db();
  return new Promise((ok, no) => {
    const t = d.transaction(store, mode), r = fn(t.objectStore(store));
    t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => no(t.error || new Error(L`Browser storage failed.`));
  });
}

/* ---------- places a project can live ---------- */
class FolderPlace {
  kind = 'folder';
  constructor(handle) { this.handle = handle; this.label = handle.name; }
  async read(name = FILE) {
    try { return await (await (await this.handle.getFileHandle(name)).getFile()).text(); }
    catch (e) { if (e.name === 'NotFoundError') return null; throw e; }
  }
  async write(text, name = FILE) {
    const w = await (await this.handle.getFileHandle(name, { create: true })).createWritable();
    await w.write(text); await w.close();
  }
  async putFile(name, blob) {
    const dir = await this.handle.getDirectoryHandle(DOCS, { create: true });
    const w = await (await dir.getFileHandle(name, { create: true })).createWritable();
    await w.write(blob); await w.close();
  }
  async getFile(name) { return (await (await this.handle.getDirectoryHandle(DOCS)).getFileHandle(name)).getFile(); }
  async delFile(name) { try { await (await this.handle.getDirectoryHandle(DOCS)).removeEntry(name); } catch { /* already gone */ } }
}
class BrowserPlace {
  kind = 'browser'; get label() { return L`This browser`; }
  constructor(id) { this.id = id; }
  read() { return idb('projects', 'readonly', s => s.get(this.id)).then(x => x ?? null); }
  write(text, name = FILE) { return idb('projects', 'readwrite', s => s.put(text, name === FILE ? this.id : this.id + ':backup')); }
  putFile(name, blob) { return idb('files', 'readwrite', s => s.put(blob, this.id + '/' + name)); }
  async getFile(name) { const b = await idb('files', 'readonly', s => s.get(this.id + '/' + name)); if (!b) throw new Error('missing'); return b; }
  delFile(name) { return idb('files', 'readwrite', s => s.delete(this.id + '/' + name)); }
}

export const canUseFolders = 'showDirectoryPicker' in window;

export const store = {
  project: null, place: null, me: localStorage.tagbookName || '',
  status: 'saved', listeners: new Set(), undoStack: [], redoStack: [], token: null,

  on(fn) { this.listeners.add(fn); },
  emit(what) { for (const f of this.listeners) f(what); },
  setMe(n) { this.me = n.trim(); localStorage.tagbookName = this.me; },

  /* recents */
  async recents() {
    const d = await db();
    return new Promise(ok => { const r = d.transaction('recents').objectStore('recents').getAll(); r.onsuccess = () => ok(r.result.sort((a, b) => b.at - a.at)); });
  },
  remember() {
    const p = this.project;
    return idb('recents', 'readwrite', s => s.put({ id: p.id, name: p.name, kind: this.place.kind, label: this.place.label, handle: this.place.handle, at: Date.now(), docs: p.docs.length }, p.id));
  },
  forget: id => idb('recents', 'readwrite', s => s.delete(id)),
  async deleteBrowserProject(id) {
    await idb('projects', 'readwrite', s => { s.delete(id); s.delete(id + ':backup'); });
    await idb('files', 'readwrite', s => s.delete(IDBKeyRange.bound(id + '/', id + '/\uffff')));
    await this.forget(id);
  },

  /* open and create */
  blank: name => ({ format: 'tagbook', version: 1, id: uid('p'), name, docs: [], tags: [], quotes: [], sections: [], summary: '', refs: [], notes: '', ignoreWords: '', aiEnabled: false }),
  async create(name, handle) {
    const p = this.blank(name), place = handle ? new FolderPlace(handle) : new BrowserPlace(p.id);
    if (handle && await place.read() != null) throw new Error(L`That folder already holds a Tagbook project. Open it instead, or choose an empty folder.`);
    this.adopt(p, place); await this.save(true); await this.remember();
  },
  async openFolder(handle) {
    if (await handle.queryPermission({ mode: 'readwrite' }) !== 'granted' && await handle.requestPermission({ mode: 'readwrite' }) !== 'granted')
      throw new Error(L`The browser needs your permission to read and save in that folder.`);
    await this.load(new FolderPlace(handle));
  },
  openBrowser(id) { return this.load(new BrowserPlace(id)); },
  async load(place) {
    const text = await place.read();
    if (text == null) throw new Error(place.kind === 'folder' ? L`No Tagbook project was found in that folder. Choose the folder that contains tagbook-project.json.` : L`That project is no longer stored in this browser.`);
    const p = this.parse(text);
    this.adopt(p, place);
    await place.write(text, BACKUP).catch(() => {});
    await this.remember();
  },
  parse(text) {
    let p; try { p = JSON.parse(text); } catch { throw new Error(L`The project file is damaged or only partly synced. Wait for syncing to finish, or restore tagbook-project.backup.json.`); }
    if (p.format !== 'tagbook') throw new Error(L`That is not a Tagbook project.`);
    if (p.version > 1) throw new Error(L`This project was saved by a newer version of Tagbook. Reload the page to update.`);
    return p;
  },
  adopt(p, place) { this.project = p; this.place = place; this.token = p.saveToken || null; this.undoStack = []; this.redoStack = []; this.setStatus('saved'); },
  async close() { await this.flush(); if (this.status !== 'saved') throw new Error(L`The last changes could not be saved, so the project was left open.`); this.project = this.place = null; },

  /* saving */
  setStatus(s) { this.status = s; this.emit('status'); },
  touch() { this.setStatus('dirty'); this.later(); },
  later: debounce(() => store.save(), 900),
  async flush() { if (this.saving) await this.saving; if (this.status === 'dirty' || this.status === 'error') await this.save(); },
  async save(force) {
    if (!this.project || this.status === 'conflict' && !force) return;
    if (this.saving) { await this.saving; if (this.status !== 'dirty' && !force) return; }
    return this.saving = this._save(force).finally(() => { this.saving = null; });
  },
  async _save(force) {
    const p = this.project, place = this.place;
    this.setStatus('saving');
    try {
      if (!force) { // another computer or tab may have saved since we last did
        const disk = await place.read();
        if (disk) {
          let t; try { t = JSON.parse(disk).saveToken || null; } catch { throw new Error(L`The saved file is still syncing.`); }
          if (t !== this.token) { this.setStatus('conflict'); this.emit('conflict'); return; }
        }
      }
      const token = uid(), out = { ...p, saveToken: token, savedAt: new Date().toISOString(), savedBy: this.me };
      await place.write(JSON.stringify(out, null, 1));
      this.token = token;
      if (this.status === 'saving') this.setStatus('saved'); // edits made meanwhile leave it "dirty"
    } catch (e) { console.error(e); this.error = e; this.setStatus('error'); setTimeout(() => { if (this.status === 'error') this.save(); }, 8000); }
  },
  async reload() { const pl = this.place; this.adopt(this.parse(await pl.read()), pl); this.emit('project'); },
  async overwrite() { const d = await this.place.read(); if (d) await this.place.write(d, BACKUP); this.status = 'dirty'; await this.save(true); },

  /* edits and undo (tags and highlights) */
  snap() { return JSON.stringify({ tags: this.project.tags, quotes: this.project.quotes }); },
  edit(fn, { undo = true } = {}) {
    if (undo) { this.undoStack.push(this.snap()); if (this.undoStack.length > 40) this.undoStack.shift(); this.redoStack = []; }
    const r = fn(this.project); this.touch(); this.emit('data'); return r;
  },
  clearUndo() { this.undoStack = []; this.redoStack = []; },
  step(from, to) { if (!from.length) return false; to.push(this.snap()); Object.assign(this.project, JSON.parse(from.pop())); this.touch(); this.emit('data'); return true; },
  undo() { return this.step(this.undoStack, this.redoStack); },
  redo() { return this.step(this.redoStack, this.undoStack); },

  /* lookups */
  tag(id) { return this.project.tags.find(t => t.id === id); },
  doc(id) { return this.project.docs.find(d => d.id === id); },
  quote(id) { return this.project.quotes.find(q => q.id === id); },
  path(id) { return tagPath(this.project, id); },
  attrNames() { const s = new Set(); for (const d of this.project.docs) for (const k of Object.keys(d.attrs || {})) s.add(k); return [...s]; },
  coders() { return [...new Set(this.project.quotes.map(q => q.coder))]; },
  tree() { // tags in display order with depth
    const kids = new Map(); const ids = new Set(this.project.tags.map(t => t.id));
    for (const t of this.project.tags) { const k = ids.has(t.parent) ? t.parent : null; (kids.get(k) || kids.set(k, []).get(k)).push(t); }
    const out = [], walk = (k, depth) => { for (const t of (kids.get(k) || []).sort((a, b) => a.name.localeCompare(b.name))) { out.push({ tag: t, depth }); walk(t.id, depth + 1); } };
    walk(null, 0); return out;
  },
  findTag(name) { // accepts "Parent / Child" or a bare name
    const n = name.trim().toLowerCase();
    return this.project.tags.find(t => this.path(t.id).toLowerCase() === n) || this.project.tags.find(t => t.name.toLowerCase() === n);
  },
  makeTag(name) { // call inside edit()
    const found = this.findTag(name); if (found) return found;
    let parent = null, tag;
    for (const part of name.split(/\s*\/\s*/).filter(Boolean)) {
      tag = this.project.tags.find(t => (t.parent || null) === parent && t.name.toLowerCase() === part.toLowerCase());
      if (!tag) {
        const used = this.project.tags.map(t => t.color), free = COLORS.find(c => !used.includes(c));
        tag = { id: uid('t'), name: part, parent, color: parent ? this.tag(parent).color : free || COLORS[this.project.tags.length % COLORS.length], definition: '', summary: '', refs: [] };
        this.project.tags.push(tag);
      }
      parent = tag.id;
    }
    return tag;
  },

  /* documents */
  async addDoc(d, blob) {
    const doc = { id: uid('d'), attrs: {}, summary: '', refs: [], notes: '', text: '', addedAt: new Date().toISOString(), ...d };
    doc.hash = doc.text ? hash(doc.text) : hash(`${doc.name}|${blob?.size}`);
    if (blob) { doc.file = `${doc.id}-${safeName(doc.fileName || doc.name)}`; await this.place.putFile(doc.file, blob); }
    this.project.docs.push(doc); return doc;
  },
  async removeDoc(doc) {
    this.project.docs = this.project.docs.filter(d => d !== doc);
    this.project.quotes = this.project.quotes.filter(q => q.docId !== doc.id);
    this.clearUndo(); this.touch(); this.emit('data');
    if (doc.file) await this.place.delFile(doc.file);
  },

  /* one-file copies, for backup and sharing */
  async exportZip() {
    await loadScript('vendor/jszip.min.js');
    const z = new JSZip(), missing = [];
    z.file(FILE, JSON.stringify(this.project));
    for (const d of this.project.docs) if (d.file) { try { z.file(`${DOCS}/${d.file}`, await this.place.getFile(d.file)); } catch { missing.push(d.name); } }
    return { blob: await z.generateAsync({ type: 'blob', compression: 'STORE' }), missing };
  },
  async readZip(file) {
    await loadScript('vendor/jszip.min.js');
    let z; try { z = await JSZip.loadAsync(file); } catch { throw new Error(L`That is not a Tagbook copy. Choose the .zip file made with “Save a copy”.`); }
    if (!z.file(FILE)) throw new Error(L`That .zip file does not contain a Tagbook project.`);
    return { project: this.parse(await z.file(FILE).async('string')), file: async n => { const f = z.file(`${DOCS}/${n}`); return f ? f.async('blob') : null; } };
  },
  async importZip(file, handle) {
    const { project, file: get } = await this.readZip(file);
    project.id = uid('p');
    const place = handle ? new FolderPlace(handle) : new BrowserPlace(project.id);
    if (handle && await place.read() != null) throw new Error(L`That folder already holds a Tagbook project. Choose an empty folder.`);
    for (const d of project.docs) if (d.file) { const b = await get(d.file); if (b) await place.putFile(d.file, b); }
    this.adopt(project, place); await this.save(true); await this.remember();
  },

  // Adds someone else's highlights to this project. Returns counts for the message shown afterwards.
  async mergeZip(file, askName) {
    const { project: inc, file: get } = await this.readZip(file), p = this.project;
    let from = inc.quotes.filter(q => q.coder !== this.me), rename = null;
    if (!from.length) {
      if (!inc.quotes.length) throw new Error(L`That copy has no highlights in it.`);
      rename = await askName(this.me); if (!rename) return null;
      from = inc.quotes;
    }
    const res = { quotes: 0, docs: 0, tags: 0, coders: new Set() }, docMap = new Map(), tagMap = new Map(), before = p.tags.length;
    for (const d of inc.docs) {
      const same = p.docs.find(x => x.id === d.id && x.hash === d.hash) || p.docs.find(x => x.hash === d.hash && x.name === d.name) || p.docs.find(x => x.hash === d.hash && x.text);
      if (same) { docMap.set(d.id, same.id); if (!same.source && d.source) same.source = d.source; continue; }
      if (!from.some(q => q.docId === d.id)) continue;
      const copy = { ...structuredClone(d), id: uid('d') }; if (d.file) { const b = await get(d.file); if (b) { copy.file = `${copy.id}-${safeName(d.fileName || d.name)}`; await this.place.putFile(copy.file, b); } }
      p.docs.push(copy); docMap.set(d.id, copy.id); res.docs++;
    }
    for (const q of from) {
      const tags = q.tags.map(id => {
        if (!tagMap.has(id)) {
          const path = tagPath(inc, id); if (!path) return null;
          const exact = p.tags.find(t => this.path(t.id).toLowerCase() === path.toLowerCase());
          const t = exact || this.makeTag(path), src = inc.tags.find(x => x.id === id);
          if (!t.definition && src?.definition) t.definition = src.definition; tagMap.set(id, t.id);
        }
        return tagMap.get(id);
      }).filter(Boolean);
      const coder = rename || q.coder, id = rename ? hash(rename + q.id) : q.id, copy = { ...q, id, coder, tags: [...new Set(tags)], docId: docMap.get(q.docId) };
      const at = p.quotes.findIndex(x => x.id === id); at >= 0 ? p.quotes.splice(at, 1, copy) : p.quotes.push(copy);
      res.quotes++; res.coders.add(coder);
    }
    res.tags = p.tags.length - before; this.clearUndo(); this.touch(); this.emit('data'); return res;
  },
};
window.addEventListener('beforeunload', e => { if (store.project && store.status !== 'saved') { store.save(); e.preventDefault(); } });
