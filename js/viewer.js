// Shows a document and draws highlights, with tags in the margin beside them.
import { h, fill, fmtTime, debounce, clean } from './util.js';
import { pdfjs, pageString } from './importers.js';
import { pieces } from './fix.js';
import { L } from './i18n.js';

// Make el's children match list, touching only what differs.
const sync = (el, list) => { const want = new Set(list); for (const c of [...el.childNodes]) if (!want.has(c)) c.remove(); let at = el.firstChild; for (const n of list) if (n === at) at = at.nextSibling; else el.insertBefore(n, at); };
export class Viewer {
  constructor(host, cb) {
    this.host = host; this.cb = cb; this.zoom = 1; this.segs = []; this.quotes = [];
    this.ro = new ResizeObserver(debounce(() => { if (!this.doc) return; if (this.doc.kind === 'pdf' && Math.abs(this.host.clientWidth - this.laidOut) > 4) this.relayPdf(); else this.draw(); }, 120));
    this.ro.observe(host);
    host.addEventListener('mouseup', e => { if (e.button === 0) setTimeout(() => this.onUp(e)); });
  }
  close() { this.job = {}; this.io?.disconnect(); this.pdf?.destroy(); this.pdf = null; if (this.url) URL.revokeObjectURL(this.url); this.url = null; this.media = null; this.doc = null; this.segs = []; this.pending = null; this.mark = null; this.host.replaceChildren(); }

  async open(doc, getBlob) {
    this.close(); const job = this.job = {}; this.doc = doc; this.regionMode = doc.kind === 'image' || !!doc.scanned;
    this.hl = h('div', { class: 'hl-layer' }); this.margin = h('div', { class: 'margin' });
    this.sheet = h('div', { class: 'sheet ' + doc.kind }); this.wrap = h('div', { class: 'wrap ' + doc.kind }, this.sheet, this.hl, this.margin);
    this.host.append(this.wrap); this.host.scrollTop = 0;
    if (doc.kind !== 'text') {
      let blob; try { blob = await getBlob(); } catch { if (this.job === job) this.sheet.append(h('p', { class: 'empty' }, L`The original file (${doc.fileName}) is missing from the project folder. If the folder is synced, wait for it to finish downloading, then open the document again.`)); if (doc.text) this.text(); return; }
      if (this.job !== job) return;
      if (doc.kind === 'pdf') { await this.openPdf(blob, job); return; }
      this.url = URL.createObjectURL(blob);
      if (doc.kind === 'image') {
        const img = h('img', { src: this.url, alt: doc.name, draggable: 'false' }), pg = h('div', { class: 'img-page' }, img);
        pg.dataset.page = 1; this.sheet.append(pg); this.region(pg); await img.decode().catch(() => {});
      } else this.openMedia();
    }
    if (doc.text) this.text();
    if (this.job === job) this.draw();
  }

  /* ---- text ---- */
  text() {
    const box = h('div', { class: 'text' }), cues = new Map((this.doc.cues || []).map(c => [c.s, c])); let s = 0;
    for (const line of this.doc.text.split('\n')) {
      const p = h('p', { class: line.trim() ? '' : 'gap' }, line); p.dataset.s = s;
      if (line) this.segs.push({ el: p, s, e: s + line.length });
      const c = cues.get(s);
      if (c) box.append(h('div', { class: 'cue' }, h('button', { class: 'stamp', title: L`Play from here`, onclick: () => this.seek(c.t) }, fmtTime(c.t)), p)); else box.append(p);
      s += line.length + 1;
    }
    this.sheet.append(box);
  }

  /* ---- PDF ---- */
  async openPdf(blob, job) {
    const lib = await pdfjs(); let pdf;
    try { pdf = await lib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) }).promise; } catch { this.sheet.append(h('p', { class: 'empty' }, L`This PDF could not be opened.`)); return; }
    if (this.job !== job) return pdf.destroy();
    this.pdf = pdf; this.sizes = [];
    for (let i = 1; i <= pdf.numPages; i++) { const v = (await pdf.getPage(i)).getViewport({ scale: 1 }); if (this.job !== job) return; this.sizes.push([v.width, v.height]); }
    this.layPdf();
  }
  relayPdf() { // the spot in the middle of the view stays in the middle
    const v = this.host.getBoundingClientRect(), y = v.top + this.host.clientHeight / 2, x = v.left + this.host.clientWidth / 2;
    let n = [...this.sheet.children].findIndex(p => p.getBoundingClientRect().bottom > y); if (n < 0) n = this.sizes.length - 1;
    const r = this.sheet.children[n]?.getBoundingClientRect(), whole = r && r.left >= v.left && r.right <= v.left + this.host.clientWidth;
    const fy = r ? (y - r.top) / r.height : 0, fx = !r || whole ? .5 : (x - r.left) / r.width; this.layPdf();
    const q = this.sheet.children[n]?.getBoundingClientRect(); if (!q) return;
    this.host.scrollTop += q.top + fy * q.height - y; this.host.scrollLeft += q.left + fx * q.width - x;
  }
  layPdf() {
    this.io?.disconnect(); this.sheet.replaceChildren(); this.segs = []; this.laidOut = this.host.clientWidth; const gen = this.gen = {};
    const room = Math.max(300, this.host.clientWidth - 260), base = Math.max(...this.sizes.map(s => s[0])); this.scale = Math.min(1.6, room / base) * this.zoom;
    this.io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting && !e.target.dataset.done) { e.target.dataset.done = 1; this.pdfPage(e.target, gen); } }), { root: this.host, rootMargin: '900px' });
    this.sizes.forEach(([w, ht], i) => {
      const pg = h('div', { class: 'pdf-page', style: { width: w * this.scale + 'px', height: ht * this.scale + 'px', '--scale-factor': String(this.scale) } });
      pg.dataset.page = i + 1; this.sheet.append(pg); this.region(pg); this.io.observe(pg);
    });
    this.draw();
  }
  async pdfPage(pg, gen) {
    const lib = await pdfjs(), n = +pg.dataset.page, page = await this.pdf.getPage(n); if (this.gen !== gen) return;
    const vp = page.getViewport({ scale: this.scale }), dpr = Math.min(2, devicePixelRatio || 1);
    const c = h('canvas'); c.width = vp.width * dpr; c.height = vp.height * dpr;
    const content = await page.getTextContent(), layer = h('div', { class: 'textLayer' }); if (this.gen !== gen) return;
    pg.append(c, layer);
    page.render({ canvasContext: c.getContext('2d'), viewport: vp, transform: [dpr, 0, 0, dpr, 0, 0] }).promise.catch(() => {});
    const tl = new lib.TextLayer({ textContentSource: content, container: layer, viewport: vp }); await tl.render(); if (this.gen !== gen) return;
    const { at } = pageString(content), base = this.doc.pages[n - 1];
    tl.textDivs.forEach((d, i) => { const len = d.textContent.length; if (len) { const s = base + at[i]; d.dataset.s = s; this.segs.push({ el: d, s, e: s + len }); } });
    this.segs.sort((a, b) => a.s - b.s);
    this.draw(); if (this.want) { const q = this.want; this.want = null; this.reveal(q); }
  }
  setZoom(z) { this.zoom = Math.max(.5, Math.min(3, z)); if (this.pdf) this.relayPdf(); }
  pageOf(offset) { const p = this.doc.pages; let i = p.length - 1; while (i > 0 && p[i] > offset) i--; return i + 1; }

  /* ---- audio and video ---- */
  openMedia() {
    const d = this.doc; this.media = h(d.kind, { src: this.url, controls: true, preload: 'metadata' });
    this.range = h('span', { class: 'range' });
    const say = () => { this.range.textContent = this.mark == null ? '' : L`Starts at ${fmtTime(this.mark)}`; this.endBtn.disabled = this.mark == null; };
    this.endBtn = h('button', { class: 'btn primary', onclick: () => this.markEnd() }, L`End and tag`, h('kbd', {}, 'O'));
    this.markStart = () => { this.mark = this.media.currentTime; say(); };
    this.markEnd = () => {
      if (this.mark == null) return; let a = this.mark, b = this.media.currentTime; if (b < a) [a, b] = [b, a]; if (b - a < .2) b = Math.min(d.duration, a + 1);
      this.media.pause(); this.mark = null; say();
      const r = this.track.getBoundingClientRect(); this.cb.select({ type: 'time', start: +a.toFixed(2), end: +b.toFixed(2), text: this.cueText(a, b) }, { left: r.left + r.width * a / d.duration, right: r.left + r.width * b / d.duration, top: r.top, bottom: r.bottom });
    };
    this.track = h('div', { class: 'track', title: L`Click to jump`, onclick: e => { const id = e.target.dataset?.q; if (id) return this.cb.pick(id, e.target.getBoundingClientRect()); const r = this.track.getBoundingClientRect(); this.seek((e.clientX - r.left) / r.width * d.duration, false); } });
    this.sheet.append(h('div', { class: 'player' }, this.media, this.track,
      h('div', { class: 'row' }, h('button', { class: 'btn', onclick: this.markStart }, L`Mark start`, h('kbd', {}, 'I')), this.endBtn, this.range), this.clips = h('div', { class: 'clips' })));
    if (!d.text) this.sheet.append(h('p', { class: 'empty small' }, L`No transcript yet. Use “Add transcript” above to attach one (.vtt, .srt, .docx or .txt), then you can highlight its words too.`));
    say();
  }
  cueText(a, b) { const d = this.doc; if (!d.cues) return ''; return clean(d.cues.filter(c => c.t < b && c.end > a).map(c => d.text.slice(c.s, (d.text.indexOf('\n', c.s) + 1 || d.text.length + 1) - 1)).join(' ')); }
  seek(t, play = true) { if (!this.media) return; this.media.currentTime = t; if (play) this.media.play().catch(() => {}); }

  /* ---- regions on images and PDF pages ---- */
  region(pg) {
    pg.addEventListener('pointerdown', e => {
      if (!this.regionMode || e.button || e.target.closest('.hl')) return; e.preventDefault();
      const r = pg.getBoundingClientRect(), cl = v => Math.max(0, Math.min(1, v)), x0 = cl((e.clientX - r.left) / r.width), y0 = cl((e.clientY - r.top) / r.height);
      const box = h('div', { class: 'rubber' }); pg.append(box); let q;
      const mv = ev => { const x1 = cl((ev.clientX - r.left) / r.width), y1 = cl((ev.clientY - r.top) / r.height); q = { x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0), h: Math.abs(y1 - y0) }; Object.assign(box.style, { left: q.x * 100 + '%', top: q.y * 100 + '%', width: q.w * 100 + '%', height: q.h * 100 + '%' }); };
      const up = () => {
        window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); const b = box.getBoundingClientRect(); box.remove();
        if (q && b.width > 6 && b.height > 6) { this.justDrew = true; for (const k in q) q[k] = +q[k].toFixed(4); this.cb.select({ type: 'area', page: +pg.dataset.page, ...q, text: '' }, b); }
      };
      window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
    });
  }

  /* ---- selection and clicks ---- */
  onUp(e) {
    if (this.justDrew) { this.justDrew = false; return; }
    if (e.target.closest('.margin, button, .player')) return;
    const sel = getSelection();
    if (sel.rangeCount && !sel.isCollapsed && !this.regionMode) {
      const r = sel.getRangeAt(0); let s = Infinity, en = -1;
      if (!this.sheet?.contains(r.commonAncestorContainer) && r.commonAncestorContainer !== this.wrap) return;
      for (const g of this.segs) {
        if (!r.intersectsNode(g.el)) continue; const t = g.el.firstChild; if (!t) continue;
        const a = r.startContainer === t ? r.startOffset : r.comparePoint(t, 0) < 0 ? t.length : 0, b = r.endContainer === t ? r.endOffset : r.comparePoint(t, t.length) > 0 ? 0 : t.length;
        if (b > a) { s = Math.min(s, g.s + a); en = Math.max(en, g.s + b); }
      }
      if (en > s) { // leave spaces at the ends out of the highlight
        const raw = this.doc.text.slice(s, en); s += raw.length - raw.trimStart().length; en -= raw.length - raw.trimEnd().length;
        if (en > s) { const b = r.getBoundingClientRect(); this.cb.select({ type: 'text', start: s, end: en, text: this.doc.text.slice(s, en) }, b); }
      }
      return;
    }
    const hit = this.at(e.clientX, e.clientY); if (hit) this.cb.pick(hit.id, new DOMRect(e.clientX, e.clientY, 0, 0)); else this.cb.none();
  }
  at(x, y) { // smallest highlight under the pointer
    let best = null, size = Infinity;
    for (const el of this.hl.children) { const r = el.getBoundingClientRect(); if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) { const q = this.quotes.find(k => k.id === el.dataset.q); if (!q) continue; const n = q.type === 'area' ? q.w * q.h * 1e6 : q.end - q.start; if (n < size) { size = n; best = q; } } }
    return best;
  }

  /* ---- drawing ---- */
  rects(q) {
    if (q.cuts?.length) return pieces(q).flatMap(([start, end]) => this.rects({ type: 'text', start, end }));
    if (q.type === 'area') { const pg = this.sheet.querySelector(`[data-page="${q.page}"]`); if (!pg) return []; const r = pg.getBoundingClientRect(); return [new DOMRect(r.left + q.x * r.width, r.top + q.y * r.height, q.w * r.width, q.h * r.height)]; }
    if (q.type !== 'text') return [];
    let lo = 0, hi = this.segs.length; while (lo < hi) { const m = (lo + hi) >> 1; this.segs[m].e <= q.start ? lo = m + 1 : hi = m; }
    const out = [];
    for (let i = lo; i < this.segs.length && this.segs[i].s < q.end; i++) {
      const g = this.segs[i], t = g.el.firstChild; if (!t) continue; const r = document.createRange();
      r.setStart(t, Math.max(0, q.start - g.s)); r.setEnd(t, Math.min(t.length, q.end - g.s)); out.push(...[...r.getClientRects()].filter(x => x.width > .5));
    }
    return out;
  }
  show(quotes, activeId, pending) { this.quotes = quotes; this.active = activeId; this.pending = pending; this.draw(true); }
  draw(keep) { // keep: the page has not moved, so positions measured before are still right
    if (!keep || !this.drawn) { this.drawn = new Map(); this.indent = -1; }
    if (!this.doc || !this.hl) return; const o = this.wrap.getBoundingClientRect(), old = this.drawn, next = new Map(), marks = [], notes = [], lines = [];
    const measure = q => this.rects(q).map(r => ({ left: r.left - o.left, top: r.top - o.top, width: r.width, height: r.height, bottom: r.bottom - o.top }));
    const paint = (q, rs, cls, color) => rs.map(r => { const el = h('div', { class: `hl ${q.type} ${cls}`, style: { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', '--c': color } }); el.dataset.q = q.id || ''; return el; });
    for (const q of this.quotes) { // only highlights that changed are built again
      const look = this.cb.look(q), on = q.id === this.active, spot = JSON.stringify([q.type, q.start, q.end, q.cuts, q.page, q.rect, q.x, q.y, q.w, q.h]), sig = JSON.stringify([spot, on, look.color, look.star, look.note, look.tags.map(t => [t.name, t.color])]);
      let l = old.get(q.id);
      if (l?.sig !== sig) { const rs = l?.spot === spot ? l.rs : measure(q); l = { q, look, sig, spot, rs, on, marks: paint(q, rs, on ? 'active' : '', look.color), top: Math.min(...rs.map(r => r.top)), bottom: Math.max(...rs.map(r => r.bottom)) }; }
      next.set(q.id, l); marks.push(...l.marks); if (l.rs.length) lines.push(l);
    }
    this.drawn = next;
    if (this.pending) marks.push(...paint(this.pending, measure(this.pending), 'pending', 'var(--accent)'));
    sync(this.hl, marks);
    lines.sort((a, b) => a.top - b.top || b.bottom - a.bottom);
    const lanes = [];
    for (const l of lines) { // overlapping highlights get side-by-side brackets
      let k = lanes.findIndex(b => b <= l.top); if (k < 0) k = lanes.length; lanes[k] = l.bottom; k = Math.min(k, 5);
      l.bracket ||= h('div', { class: 'bracket', style: { top: l.top + 'px', height: Math.max(8, l.bottom - l.top) + 'px', '--c': l.look.color } });
      if (l.lane !== k) { l.lane = k; l.bracket.style.left = k * 6 + 'px'; }
      l.card ||= h('button', { class: 'mcard' + (l.on ? ' active' : ''), onclick: e => this.cb.pick(l.q.id, e.currentTarget.getBoundingClientRect()) }, l.look.star && h('span', { class: 'star', title: L`Key quote` }, '★'),
        l.look.tags.length ? l.look.tags.map(t => h('span', { class: 'chip', style: { '--c': t.color } }, t.name)) : h('span', { class: 'chip none' }, L`No tag`), l.look.note && h('span', { class: 'mnote' }, l.look.note));
      notes.push(l.bracket, l.card);
    }
    sync(this.margin, notes); const indent = Math.min(lanes.length, 6) * 6 + 6; let y = 0;
    if (indent !== this.indent) { this.indent = indent; for (const l of lines) { l.card.style.left = indent + 'px'; l.tall = 0; } }
    for (const l of lines) if (!l.tall) l.card.style.left = indent + 'px';
    for (const l of lines) l.tall ||= l.card.offsetHeight;
    for (const l of lines) { y = Math.max(y, l.top); if (l.y !== y) { l.y = y; l.card.style.top = y + 'px'; } y += l.tall + 3; }
    this.margin.style.minHeight = y + 'px';
    if (this.track) fill(this.track, this.quotes.filter(q => q.type === 'time').map((q, i) => { const look = this.cb.look(q), el = h('div', { class: 'seg' + (q.id === this.active ? ' active' : ''), title: `${fmtTime(q.start)}–${fmtTime(q.end)}  ${look.tags.map(t => t.name).join(', ') || L`No tag`}`, style: { left: q.start / this.doc.duration * 100 + '%', width: Math.max(.4, (q.end - q.start) / this.doc.duration * 100) + '%', top: 3 + (i % 3) * 11 + 'px', '--c': look.color } }); el.dataset.q = q.id; return el; }));
    if (this.media) fill(this.clips, this.quotes.filter(q => q.type === 'time').sort((a, b) => a.start - b.start).map(q => { const look = this.cb.look(q); return h('div', { class: 'clip' }, h('button', { class: 'stamp', title: L`Play this clip`, onclick: () => this.seek(q.start) }, `${fmtTime(q.start)}–${fmtTime(q.end)}`), h('button', { class: 'mcard flat' + (q.id === this.active ? ' active' : ''), onclick: e => this.cb.pick(q.id, e.currentTarget.getBoundingClientRect()) }, look.tags.length ? look.tags.map(t => h('span', { class: 'chip', style: { '--c': t.color } }, t.name)) : h('span', { class: 'chip none' }, L`No tag`), look.note && h('span', { class: 'mnote' }, look.note))); }));
  }
  reveal(q) {
    if (q.type === 'time') { this.seek(q.start, false); this.host.scrollTo({ top: 0 }); return null; }
    let r = this.rects(q)[0];
    if (!r && this.pdf) { const pg = this.sheet.querySelector(`[data-page="${this.pageOf(q.start)}"]`); if (pg && !pg.dataset.done) { this.want = q; pg.scrollIntoView({ block: 'start' }); } return null; }
    if (r) this.host.scrollTop += r.top - this.host.getBoundingClientRect().top - this.host.clientHeight / 3;
    return this.rects(q)[0] || null;
  }
}
