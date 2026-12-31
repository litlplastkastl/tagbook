// All statistics. Pure functions, no page access, so tests/index.html can check them.

export const quotesOf = (p, coder) => coder ? p.quotes.filter(q => q.coder === coder) : p.quotes;

export function tagPath(p, id) {
  const byId = new Map(p.tags.map(t => [t.id, t]));
  const out = []; let t = byId.get(id), guard = 0;
  while (t && guard++ < 50) { out.unshift(t.name); t = byId.get(t.parent); }
  return out.join(' / ');
}

export function descendants(tags, id) {
  const out = new Set([id]); let grew = true;
  while (grew) { grew = false; for (const t of tags) if (t.parent && out.has(t.parent) && !out.has(t.id)) { out.add(t.id); grew = true; } }
  return out;
}

export function tagCounts(p, coder) {
  const qs = quotesOf(p, coder);
  return p.tags.map(t => {
    const own = qs.filter(q => q.tags.includes(t.id));
    const fam = descendants(p.tags, t.id);
    const all = fam.size === 1 ? own : qs.filter(q => q.tags.some(x => fam.has(x)));
    return { tag: t, count: own.length, withSub: all.length, docs: new Set(own.map(q => q.docId)).size };
  });
}

// Map "tagId|docId" -> number of highlights
export function tagByDoc(p, coder) {
  const m = new Map();
  for (const q of quotesOf(p, coder)) for (const t of q.tags) { const k = t + '|' + q.docId; m.set(k, (m.get(k) || 0) + 1); }
  return m;
}

export function overlaps(a, b) {
  if (a.docId !== b.docId || a.type !== b.type) return false;
  if (a.type === 'area') return a.page === b.page && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  return a.start < b.end && b.start < a.end;
}

// Two tags co-occur when they are on the same highlight, or on two highlights that overlap.
// strength = n12 / (n1 + n2 - n12), from 0 to 1.
export function cooccurrence(p, coder) {
  const qs = quotesOf(p, coder).filter(q => q.tags.length);
  const n = new Map(), pair = new Map();
  const bump = (a, b) => { const k = a < b ? a + '|' + b : b + '|' + a; pair.set(k, (pair.get(k) || 0) + 1); };
  const byDoc = new Map();
  for (const q of qs) {
    q.tags.forEach((t, i) => { n.set(t, (n.get(t) || 0) + 1); for (let j = i + 1; j < q.tags.length; j++) bump(t, q.tags[j]); });
    const k = q.docId + q.type; (byDoc.get(k) || byDoc.set(k, []).get(k)).push(q);
  }
  for (const list of byDoc.values()) {
    const area = list[0].type === 'area';
    if (!area) list.sort((a, b) => a.start - b.start);
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      if (!area && list[j].start >= list[i].end) break;
      if (!overlaps(list[i], list[j])) continue;
      const seen = new Set();
      for (const a of list[i].tags) for (const b of list[j].tags) {
        const k = a < b ? a + '|' + b : b + '|' + a;
        if (a !== b && !seen.has(k)) { seen.add(k); bump(a, b); }
      }
    }
  }
  const get = (a, b) => pair.get(a < b ? a + '|' + b : b + '|' + a) || 0;
  const strength = (a, b) => { const x = get(a, b); return x ? Math.min(1, x / Math.max(x, (n.get(a) || 0) + (n.get(b) || 0) - x)) : 0; };
  return { get, strength, n };
}

/* ---------- significance tests ---------- */
function lnGamma(x) {
  const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  let y = x, t = x + 5.5; t -= (x + 0.5) * Math.log(t);
  let s = 1.000000000190015; for (const k of c) s += k / ++y;
  return -t + Math.log(2.5066282746310005 * s / x);
}
// Upper-tail probability of the chi-square distribution
export function chi2p(x, df) {
  if (!(x > 0) || df < 1) return 1;
  const a = df / 2; x /= 2; const g = Math.exp(-x + a * Math.log(x) - lnGamma(a));
  if (x < a + 1) {
    let s = 1 / a, d = s, n = a; for (let i = 0; i < 1000; i++) { d *= x / ++n; s += d; if (d < s * 1e-14) break; }
    return Math.max(0, 1 - s * g);
  }
  let b = x + 1 - a, c = 1e300, d = 1 / b, f = d;
  for (let i = 1; i < 1000; i++) {
    const an = -i * (i - a); b += 2;
    d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300; c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300;
    d = 1 / d; const e = d * c; f *= e; if (Math.abs(e - 1) < 1e-14) break;
  }
  return Math.min(1, g * f);
}
// rows of counts -> chi-square test of independence (no continuity correction)
export function chiSquare(rows) {
  const r = rows.map(x => x.reduce((a, b) => a + b, 0)), c = rows[0].map((_, j) => rows.reduce((a, x) => a + x[j], 0));
  const N = r.reduce((a, b) => a + b, 0);
  if (r.filter(Boolean).length < 2 || c.filter(Boolean).length < 2) return null;
  let x2 = 0, minE = Infinity;
  rows.forEach((row, i) => row.forEach((o, j) => { const e = r[i] * c[j] / N; if (e) { x2 += (o - e) ** 2 / e; minE = Math.min(minE, e); } }));
  const nr = r.filter(Boolean).length, nc = c.filter(Boolean).length, df = (nr - 1) * (nc - 1);
  return { x2, df, p: chi2p(x2, df), v: Math.sqrt(x2 / (N * Math.min(nr - 1, nc - 1))), minE, N };
}
// Two-sided Fisher exact test for a 2x2 table
export function fisher(a, b, c, d) {
  const lf = n => lnGamma(n + 1), r1 = a + b, r2 = c + d, c1 = a + c, N = r1 + r2;
  const pr = x => Math.exp(lf(r1) + lf(r2) + lf(c1) + lf(N - c1) - lf(N) - lf(x) - lf(r1 - x) - lf(c1 - x) - lf(r2 - c1 + x));
  const p0 = pr(a); let p = 0;
  for (let x = Math.max(0, c1 - r2); x <= Math.min(r1, c1); x++) { const q = pr(x); if (q <= p0 * (1 + 1e-7)) p += q; }
  return Math.min(1, p);
}
export function holm(ps) {
  const idx = ps.map((p, i) => [p, i]).filter(x => x[0] != null).sort((a, b) => a[0] - b[0]), out = ps.map(() => null);
  let prev = 0; idx.forEach(([p, i], k) => { prev = Math.max(prev, Math.min(1, p * (idx.length - k))); out[i] = prev; });
  return out;
}

// Groups for one detail. Numeric details with many values become three equal-sized ranges when `ranges` is on.
export function groupDocs(docs, attr, ranges = true) {
  const val = d => String(d.attrs?.[attr] ?? '').trim(), used = docs.filter(d => val(d) !== '');
  const nums = used.map(d => Number(val(d).replace(',', '.')));
  const distinct = new Set(nums);
  if (ranges && used.length && nums.every(n => !isNaN(n)) && distinct.size > 5) {
    const s = [...nums].sort((a, b) => a - b), q = f => s[Math.min(s.length - 1, Math.floor(f * s.length))];
    const c1 = q(1 / 3), c2 = q(2 / 3);
    const bins = [n => n < c1, n => n >= c1 && n < c2, n => n >= c2].map(f => used.filter((_, i) => f(nums[i]))).filter(b => b.length);
    return bins.map(b => {
      const v = b.map(d => Number(val(d).replace(',', '.'))), lo = Math.min(...v), hi = Math.max(...v);
      return { name: lo === hi ? `${lo}` : `${lo}–${hi}`, docs: b };
    });
  }
  const m = new Map();
  for (const d of used) { const k = val(d).toLowerCase(); if (!m.has(k)) m.set(k, { name: val(d), docs: [] }); m.get(k).docs.push(d); }
  return [...m.values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
}

// For each tag: share of documents in each group that carry it, tested at document level.
export function compareGroups(p, attr, { ranges = true, coder } = {}) {
  const groups = groupDocs(p.docs, attr, ranges), m = tagByDoc(p, coder);
  const rows = p.tags.map(tag => {
    const cells = groups.map(g => {
      let docs = 0, count = 0;
      for (const d of g.docs) { const n = m.get(tag.id + '|' + d.id) || 0; count += n; if (n) docs++; }
      return { docs, of: g.docs.length, share: g.docs.length ? docs / g.docs.length : 0, count };
    });
    let test = null;
    if (groups.length > 1) {
      test = chiSquare(cells.map(c => [c.docs, c.of - c.docs]));
      if (test) {
        test.method = 'Chi-square'; test.weak = test.minE < 5;
        if (groups.length === 2 && test.weak) {
          test.p = fisher(cells[0].docs, cells[0].of - cells[0].docs, cells[1].docs, cells[1].of - cells[1].docs);
          test.method = 'Fisher exact'; test.weak = false;
        }
      }
    }
    return { tag, cells, test };
  }).filter(r => r.cells.some(c => c.count));
  const adj = holm(rows.map(r => r.test ? r.test.p : null)); rows.forEach((r, i) => { if (r.test) r.test.adj = adj[i]; });
  return { groups, rows };
}

/* ---------- words ---------- */
const EN = "a about above after again against ain't all also am an and any are aren't as at be because been before being below between both but by can can't cannot could couldn't did didn't do does doesn't doing don't down during each few for from further get got had hadn't has hasn't have haven't having he he'd he'll he's her here here's hers herself him himself his how how's i i'd i'll i'm i've if in into is isn't it it's its itself just let's like me more most mustn't my myself no nor not of off on once only or other ought our ours ourselves out over own really same shan't she she'd she'll she's should shouldn't so some such than that that's the their theirs them themselves then there there's these they they'd they'll they're they've this those through to too uh um under until up very was wasn't we we'd we'll we're we've were weren't what what's when when's where where's which while who who's whom why why's will with won't would wouldn't yeah yes you you'd you'll you're you've your yours yourself yourselves";
const ES = "a al algo algunas algunos ante antes aunque bien cada como con contra cual cuando de del desde donde dos el él ella ellas ellos en entre era eran eres es esa esas ese eso esos esta está estaba están estar estas este esto estos estoy fue fueron ha haber había han has hasta hay he la las le les lo los más me mi mis mucho muy nada ni no nos nosotros o otra otras otro otros para pero poco por porque pues que qué quien se sea ser si sí sin sobre somos son soy su sus también tan tanto te tener tengo ti tiene tienen todo todos tu tú tus un una uno unos usted ustedes va y ya yo";
export const STOP = { en: new Set(EN.split(' ')), es: new Set(ES.split(' ')) };
export const tokenize = s => (s.normalize('NFC').replace(/[‘’]/g, "'").toLowerCase().match(/[\p{L}\p{M}\p{N}]+(?:['-][\p{L}\p{M}\p{N}]+)*/gu) || []);

// "Interviewer: How are you?" -> "How are you?"
export const stripSpeakers = t => t.replace(/^[ \t]*[\p{L}\p{N}][\p{L}\p{N} .'’-]{0,28}:[ \t]+/gmu, '');

export function wordFreq(texts, { n = 1, langs = ['en', 'es'], ignore = [], min = 2 } = {}) {
  const stop = new Set(ignore.map(x => x.toLowerCase().trim())); for (const l of langs) for (const w of STOP[l]) stop.add(w);
  const m = new Map();
  texts.forEach((t, di) => {
    // Phrases never run across sentence or line ends.
    for (const part of n > 1 ? t.split(/[.!?;:\n]+/) : [t]) {
      const w = tokenize(part);
      for (let i = 0; i + n <= w.length; i++) {
        const g = w.slice(i, i + n);
        if (stop.has(g[0]) || stop.has(g[n - 1]) || (n === 1 && (g[0].length < 2 || /^\d+$/.test(g[0])))) continue;
        const k = g.join(' '), e = m.get(k) || { word: k, count: 0, docs: new Set() };
        e.count++; e.docs.add(di); m.set(k, e);
      }
    }
  });
  return [...m.values()].filter(e => e.count >= min).map(e => ({ ...e, docs: e.docs.size })).sort((a, b) => b.count - a.count || (a.word < b.word ? -1 : 1));
}

/* ---------- coder agreement ---------- */
function merge(iv) {
  const s = iv.map(x => [...x]).sort((a, b) => a[0] - b[0]), out = [];
  for (const [a, b] of s) out.length && a <= out.at(-1)[1] ? (out.at(-1)[1] = Math.max(out.at(-1)[1], b)) : out.push([a, b]);
  return out;
}
const len = iv => iv.reduce((s, [a, b]) => s + b - a, 0);
function inter(A, B) { let i = 0, j = 0, s = 0; while (i < A.length && j < B.length) { s += Math.max(0, Math.min(A[i][1], B[j][1]) - Math.max(A[i][0], B[j][0])); A[i][1] < B[j][1] ? i++ : j++; } return s; }

export function kappaFrom({ both, onlyA, onlyB, neither }) {
  const N = both + onlyA + onlyB + neither; if (!N) return null;
  const po = (both + neither) / N, a = (both + onlyA) / N, b = (both + onlyB) / N, pe = a * b + (1 - a) * (1 - b);
  return { po, pe, kappa: 1 - pe < 1e-12 ? null : (po - pe) / (1 - pe), N };
}
// Character by character for text, tenth of a second by tenth of a second for recordings.
// Only documents that both people have tagged are compared. Image and page regions are left out.
export function agreement(p, A, B) {
  const has = c => new Set(p.quotes.filter(q => q.coder === c && q.type !== 'area').map(q => q.docId));
  const a = has(A), b = has(B), docs = p.docs.filter(d => a.has(d.id) && b.has(d.id));
  const kinds = [];
  for (const d of docs) {
    if (d.text) kinds.push([d, 'text', d.text.length, 1]);
    if (d.duration && p.quotes.some(q => q.docId === d.id && q.type === 'time' && (q.coder === A || q.coder === B))) kinds.push([d, 'time', Math.round(d.duration * 10), 10]);
  }
  const rows = [];
  for (const tag of p.tags) {
    const cell = { both: 0, onlyA: 0, onlyB: 0, neither: 0 };
    for (const [d, type, size, k] of kinds) {
      const iv = c => merge(p.quotes.filter(q => q.docId === d.id && q.type === type && q.coder === c && q.tags.includes(tag.id))
        .map(q => [Math.max(0, Math.round(q.start * k)), Math.min(size, Math.round(q.end * k))]).filter(x => x[1] > x[0]));
      const x = iv(A), y = iv(B), i = inter(x, y), lx = len(x), ly = len(y);
      cell.both += i; cell.onlyA += lx - i; cell.onlyB += ly - i; cell.neither += size - lx - ly + i;
    }
    if (cell.both + cell.onlyA + cell.onlyB) rows.push({ tag, ...cell, ...kappaFrom(cell) });
  }
  let overall = null;
  if (rows.length) { // pooled kappa: average the observed and expected agreement first
    const po = rows.reduce((s, r) => s + r.po, 0) / rows.length, pe = rows.reduce((s, r) => s + r.pe, 0) / rows.length;
    overall = { po, pe, kappa: 1 - pe < 1e-12 ? null : (po - pe) / (1 - pe) };
  }
  return { docs, rows, overall };
}
export const kappaWord = k => k == null ? 'Not defined' : k < -.005 ? 'Worse than chance' : k < .005 ? 'No better than chance' : k <= .2 ? 'Slight' : k <= .4 ? 'Fair' : k <= .6 ? 'Moderate' : k <= .8 ? 'Substantial' : 'Almost perfect';
export const fmtP = p => p == null ? '' : p < .001 ? '< .001' : p.toFixed(3).replace(/^0/, '');
