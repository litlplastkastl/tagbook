import { loadScript, plural } from './util.js';
import { L, lang, locale } from './i18n.js';
import { tagCounts, cooccurrence, compareGroups, fmtP } from './stats.js';
import { bars, toPng } from './charts.js';
import { quoteText, where } from './excel.js';
import { aiUse } from './ai.js';

// opts: { ai, overview, tags:[ids], quotes:'star'|'all'|'none', together, compare: attr|'', docs, coder }
export async function buildReport(store, opts) {
  await loadScript('vendor/docx.umd.js');
  const D = window.docx, p = store.project, body = [], docs = new Map(p.docs.map(d => [d.id, d]));
  const H = (t, l = 1) => body.push(new D.Paragraph({ text: t, heading: D.HeadingLevel['HEADING_' + l], keepNext: true }));
  const P = (t, o = {}) => { for (const x of String(t).split(/\n+/)) if (x.trim()) body.push(new D.Paragraph({ children: [new D.TextRun({ text: x, ...o })], spacing: { after: 120 } })); };
  const small = t => P(t, { color: '666666', size: 18 });
  const sources = refs => { const r = (refs || []).map(r => { const q = r.quoteId && store.quote(r.quoteId), d = docs.get(q ? q.docId : r.docId); return d && `[${r.n}] ${d.name}, ${q ? where(d, q) : where(d, { type: 'text', start: r.start, end: r.end })}`; }).filter(Boolean); if (r.length) small(L`Sources: ` + r.join('; ')); };
  const drafted = x => { if (opts.ai && x.summaryAI) small(L`First drafted by AI.`); };
  const table = (head, rows) => { const c = (t, b, i) => new D.TableCell({ margins: { top: 50, bottom: 50, left: 90, right: 90 }, shading: b ? { fill: 'E4EEEC' } : undefined, children: [new D.Paragraph({ alignment: i ? D.AlignmentType.RIGHT : D.AlignmentType.LEFT, children: [new D.TextRun({ text: String(t), bold: b, size: 19 })] })] }); body.push(new D.Table({ width: { size: 100, type: D.WidthType.PERCENTAGE }, rows: [new D.TableRow({ tableHeader: true, children: head.map((x, i) => c(x, true, i)) }), ...rows.map(r => new D.TableRow({ cantSplit: true, children: r.map((x, i) => c(x, false, i)) }))] }), new D.Paragraph('')); };
  const picture = async svg => { const g = await toPng(svg, 3), w = 600; body.push(new D.Paragraph({ children: [new D.ImageRun({ type: 'png', data: await g.blob.arrayBuffer(), transformation: { width: w, height: Math.round(w * g.h / g.w) } })] })); };

  body.push(new D.Paragraph({ text: p.name, heading: D.HeadingLevel.TITLE }));
  const mine = q => !opts.coder || q.coder === opts.coder, counts = tagCounts(p, opts.coder), nq = p.quotes.filter(mine).length;
  small(`${plural(p.docs.length, 'document')}, ${plural(nq, 'highlight')}, ${plural(counts.filter(c => c.count).length, 'tag in use', 'tags in use')}${opts.coder ? L` (tagged by ${opts.coder})` : ''}. ${new Date().toLocaleDateString(lang === 'en' ? 'en' : locale(), { dateStyle: 'long' })}.`);
  if (opts.overview && p.summary) { H(L`Summary`); P(p.summary); drafted(p); sources(p.refs); }
  const top = counts.filter(c => c.count).sort((a, b) => b.count - a.count);
  if (opts.chart && top.length) { H(L`Most used tags`); await picture(bars(top.slice(0, 20).map(c => ({ label: store.path(c.tag.id), value: c.count })))); small(L`Number of highlights with each tag.` + (top.length > 20 ? L` The 20 most used of ${top.length}.` : '')); }
  const chosen = store.tree().map(x => x.tag).filter(t => opts.tags.includes(t.id));
  if (chosen.length) {
    H(L`Findings by tag`);
    for (const t of chosen) {
      const c = counts.find(c => c.tag === t); H(store.path(t.id), 2); if (c.count) small(L`${plural(c.count, 'highlight')} in ${plural(c.docs, 'document')}`);
      if (t.definition) P(t.definition, { italics: true }); if (t.summary) { P(t.summary); drafted(t); sources(t.refs); }
      if (opts.quotes !== 'none') for (const q of p.quotes.filter(q => mine(q) && q.tags.includes(t.id) && (opts.quotes === 'all' || q.star))) {
        const d = docs.get(q.docId); body.push(new D.Paragraph({ indent: { left: 400 }, spacing: { before: 60, after: 120 }, border: { left: { style: D.BorderStyle.SINGLE, size: 12, space: 10, color: t.color.slice(1) } }, children: [new D.TextRun({ text: quoteText(q) }), new D.TextRun({ text: `${d.name}, ${where(d, q)}`, break: 1, color: '666666', size: 18 })] }));
      }
    }
  }
  if (opts.together) {
    const co = cooccurrence(p, opts.coder), us = p.tags.filter(t => co.n.get(t.id)), pr = []; us.forEach((a, i) => us.slice(i + 1).forEach(b => { const n = co.get(a.id, b.id); if (n) pr.push([`${store.path(a.id)} + ${store.path(b.id)}`, n, co.strength(a.id, b.id).toFixed(2)]); })); pr.sort((a, b) => b[1] - a[1]);
    if (pr.length) { H(L`Tags used together`); table([L`Tags`, L`Times together`, L`Strength`], pr.slice(0, 20)); }
  }
  if (opts.compare) {
    const g = compareGroups(p, opts.compare, { coder: opts.coder }); if (g.groups.length > 1 && g.rows.length) { H(L`Comparison by ${opts.compare}`); table([L`Tag`, ...g.groups.map(x => `${x.name} (n = ${x.docs.length})`), 'p', L`Adjusted p`], g.rows.map(r => [store.path(r.tag.id), ...r.cells.map(c => `${c.docs} (${Math.round(c.share * 100)}%)`), r.test ? fmtP(r.test.p) + (r.test.weak ? '*' : '') : '–', r.test ? fmtP(r.test.adj) : '–'])); small(L`Documents in each group that carry the tag. Chi-square test, or Fisher exact test for two groups with small counts. Adjusted p uses the Holm method. * Expected counts under 5, so p is approximate.`); }
  }
  if (opts.docs) { const ds = p.docs.filter(d => d.summary); if (ds.length) { H(L`Document summaries`); for (const d of ds) { H(d.name, 2); P(d.summary); drafted(d); sources(d.refs); } } }
  const use = opts.ai && aiUse(p, []); if (use) { H(L`Use of AI`); P(use); }
  const doc = new D.Document({ creator: '', lastModifiedBy: '', title: p.name, styles: { default: { document: { run: { font: 'Calibri', size: 22 } }, title: { run: { size: 44, bold: true, color: '0F5F55' }, paragraph: { spacing: { after: 80 } } }, heading1: { run: { size: 30, bold: true, color: '0F5F55' }, paragraph: { spacing: { before: 360, after: 120 } } }, heading2: { run: { size: 24, bold: true }, paragraph: { spacing: { before: 240, after: 60 } } } } }, sections: [{ children: body }] });
  return D.Packer.toBlob(doc);
}
