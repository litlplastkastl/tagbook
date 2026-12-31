import { loadScript, clean, fmtTime } from './util.js';
import * as S from './stats.js';

export function where(doc, q) { // human-readable place in the document
  if (q.type === 'time') return `${fmtTime(q.start)}–${fmtTime(q.end)}`;
  if (q.type === 'area') return doc?.kind === 'pdf' ? `Page ${q.page}, region` : 'Region';
  if (doc?.kind === 'pdf') { let i = doc.pages.length - 1; while (i > 0 && doc.pages[i] > q.start) i--; return `Page ${i + 1}`; }
  if (doc?.cues) { const c = doc.cues.filter(c => c.s <= q.start).at(-1); if (c) return fmtTime(c.t); }
  return `Paragraph ${(doc?.text || '').slice(0, q.start).split('\n').filter(x => x.trim()).length + (q.start && doc.text[q.start - 1] !== '\n' ? 0 : 1)}`;
}
export const quoteText = q => clean(q.text) || (q.type === 'time' ? '[Recording clip]' : q.type === 'area' ? '[Image region]' : '');

// quotes: which highlights to list. stats: whether to add the stats sheets, which always cover the whole project.
export async function buildWorkbook(store, quotes, { stats = true, attr, coders, coder } = {}) {
  await loadScript('vendor/exceljs.min.js');
  const p = store.project, wb = new ExcelJS.Workbook(); wb.creator = 'Tagbook'; wb.created = new Date();
  const tags = store.tree().map(x => x.tag), path = new Map(tags.map(t => [t.id, store.path(t.id)])), docs = new Map(p.docs.map(d => [d.id, d])), attrs = store.attrNames();
  const cell = v => typeof v === 'string' ? (v.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '').length > 32700 ? v.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '').slice(0, 32700) + ' [cut: Excel cell limit]' : v.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '')) : v ?? null;
  const num = v => v !== '' && v != null && !isNaN(v) && String(Number(v)) === String(v) ? Number(v) : v;
  const sheet = (name, cols, rows, note) => {
    const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] });
    ws.columns = cols.map(c => ({ width: c[1] || 14 })); ws.addRow(cols.map(c => cell(c[0]))); for (const r of rows) ws.addRow(r.map(cell));
    const head = ws.getRow(1); head.font = { bold: true, color: { argb: 'FFFFFFFF' } }; head.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F5F55' } }; head.alignment = { vertical: 'middle', wrapText: true };
    cols.forEach((c, i) => { const col = ws.getColumn(i + 1); if (c[2]) col.numFmt = c[2]; col.alignment = { vertical: 'top', wrapText: (c[1] || 0) >= 30 }; });
    if (rows.length) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: rows.length + 1, column: cols.length } };
    if (note) { ws.addRow([]); const r = ws.addRow([note]); r.font = { italic: true, color: { argb: 'FF666666' } }; r.alignment = { wrapText: false }; }
    return ws;
  };
  const order = new Map(p.docs.map((d, i) => [d.id, i]));
  const qs = [...quotes].sort((a, b) => order.get(a.docId) - order.get(b.docId) || (a.page || 0) - (b.page || 0) || (a.start || 0) - (b.start || 0));
  const lead = (q, i) => { const d = docs.get(q.docId); return [i + 1, d.name, where(d, q), quoteText(q)]; }, tail = q => { const d = docs.get(q.docId); return [q.comment || '', q.star ? 'Yes' : '', q.coder, new Date(q.created), ...attrs.map(a => num(d.attrs?.[a] ?? ''))]; };
  const leadC = [['No.', 7], ['Document', 26], ['Location', 16], ['Highlighted text', 80]], tailC = [['Comment', 36], ['Key quote', 10], ['Tagged by', 16], ['Date', 12, 'yyyy-mm-dd'], ...attrs.map(a => [a, 16])];
  const sorted = q => q.tags.map(t => path.get(t)).filter(Boolean).sort();

  sheet('Highlights', [...leadC, ['Tags', 40], ...tailC], qs.map((q, i) => [...lead(q, i), sorted(q).join('; '), ...tail(q)]));
  sheet('One row per tag', [...leadC, ['Tag', 32], ['Top-level tag', 22], ...tailC], qs.flatMap((q, i) => (q.tags.length ? sorted(q) : ['']).map(t => [...lead(q, i), t, t.split(' / ')[0], ...tail(q)])));
  sheet('Column per tag', [...leadC, ...tags.map(t => [path.get(t.id), 14]), ...tailC], qs.map((q, i) => [...lead(q, i), ...tags.map(t => q.tags.includes(t.id) ? 1 : 0), ...tail(q)]));
  const counts = S.tagCounts(p, coder);
  sheet('Tag list', [['Tag', 36], ['Definition', 50], ['Highlights', 12], ['With sub-tags', 14], ['Documents', 12], ['Summary', 70]], tags.map(t => { const c = counts.find(c => c.tag === t); return [path.get(t.id), t.definition, c.count, c.withSub, c.docs, t.summary]; }));
  sheet('Documents', [['Document', 32], ['Type', 10], ['Words', 10], ['Highlights', 12], ...attrs.map(a => [a, 16]), ['Summary', 70], ['Notes', 40]], p.docs.map(d => [d.name, d.kind, d.text ? S.tokenize(d.text).length : null, S.quotesOf(p, coder).filter(q => q.docId === d.id).length, ...attrs.map(a => num(d.attrs?.[a] ?? '')), d.summary, d.notes]));
  if (!stats) return wb.xlsx.writeBuffer().then(b => new Blob([b], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));

  const who = coder ? ` Highlights by ${coder} only.` : '';
  const m = S.tagByDoc(p, coder); sheet('Tags by document', [['Document', 32], ...tags.map(t => [path.get(t.id), 14])], p.docs.map(d => [d.name, ...tags.map(t => m.get(t.id + '|' + d.id) || 0)]), 'Number of highlights with each tag in each document.' + who);
  const co = S.cooccurrence(p, coder), used = tags.filter(t => co.n.get(t.id)), pairs = [];
  used.forEach((a, i) => used.slice(i + 1).forEach(b => { const n = co.get(a.id, b.id); if (n) pairs.push([path.get(a.id), path.get(b.id), n, co.strength(a.id, b.id)]); })); pairs.sort((a, b) => b[2] - a[2]);
  sheet('Tags together', [['Tag', 32], ['Tag used with it', 32], ['Times together', 14], ['Strength (0 to 1)', 16, '0.00']], pairs, 'Counted when two tags share a highlight or sit on overlapping highlights. Strength = together / (first + second - together).' + who);
  for (const a of attr ? [attr] : attrs) {
    const g = S.compareGroups(p, a, { coder }); if (g.groups.length < 2 || g.groups.length > 12 || !g.rows.length) continue;
    const name = `Compare ${a}`.replace(/[\\/*?:[\]]/g, ' ').slice(0, 28); let nm = name, k = 2; while (wb.worksheets.some(w => w.name.toLowerCase() === nm.toLowerCase())) nm = `${name} ${k++}`;
    sheet(nm, [['Tag', 32], ...g.groups.flatMap(x => [[`${x.name}: documents with tag (of ${x.docs.length})`, 18], [`${x.name}: %`, 12, '0%'], [`${x.name}: highlights`, 14]]), ['Test', 14], ['Chi-square', 11, '0.00'], ['p', 10, '0.0000'], ['p, adjusted (Holm)', 12, '0.0000'], ["Effect size (Cramér's V)", 14, '0.00'], ['Caution', 30]],
      g.rows.map(r => [path.get(r.tag.id), ...r.cells.flatMap(c => [c.docs, c.share, c.count]), r.test?.method || 'No difference to test', r.test ? r.test.x2 : null, r.test?.p, r.test?.adj, r.test?.v, r.test?.weak ? 'Few documents: treat p as approximate' : '']), 'Tests compare how many documents in each group carry the tag.' + who);
  }
  const words = S.wordFreq(p.docs.map(d => S.stripSpeakers(d.text || '')), { ignore: (p.ignoreWords || '').split(/[\s,]+/) }).slice(0, 500); sheet('Word frequency', [['Word', 24], ['Count', 10], ['Documents', 12]], words.map(w => [w.word, w.count, w.docs]));
  if (coders?.length === 2) {
    const g = S.agreement(p, ...coders); if (g.rows.length) sheet('Coder agreement', [['Tag', 32], ["Cohen's kappa", 14, '0.00'], ['Agreement', 12, '0.0%'], ['Reading', 20]], [...g.rows.map(r => [path.get(r.tag.id), r.kappa, r.po, S.kappaWord(r.kappa)]), ['All tags (pooled)', g.overall.kappa, g.overall.po, S.kappaWord(g.overall.kappa)]], `${coders.join(' and ')}, ${g.docs.length} document(s) both tagged, compared character by character.`);
  }
  return new Blob([await wb.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
