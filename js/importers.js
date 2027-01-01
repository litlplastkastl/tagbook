// Turns files into documents: { name, kind, text, ... }. The original file is kept beside the project.
import { loadScript, loadModule, clean } from './util.js';
import { L } from './i18n.js';
let pdf;
export async function pdfjs() {
  if (!pdf) { pdf = await loadModule('../vendor/pdf.min.mjs'); pdf.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdf.worker.min.mjs', import.meta.url).href; }
  return pdf;
}
export const ACCEPT = '.txt,.md,.docx,.odt,.rtf,.html,.htm,.pptx,.pdf,.csv,.tsv,.xlsx,.vtt,.srt,.png,.jpg,.jpeg,.gif,.webp,.bmp,.mp3,.m4a,.wav,.ogg,.oga,.opus,.flac,.aac,.mp4,.m4v,.webm,.mov,.ogv';
export const ext = n => (n.match(/\.([^.]+)$/)?.[1] || '').toLowerCase();
const AUDIO = ['mp3', 'm4a', 'wav', 'ogg', 'oga', 'opus', 'flac', 'aac'], VIDEO = ['mp4', 'm4v', 'webm', 'mov', 'ogv'], IMAGE = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp'];
export const isSheet = f => ['csv', 'tsv', 'xlsx'].includes(ext(f.name));
export const isTranscript = f => ['vtt', 'srt', 'txt', 'docx'].includes(ext(f.name));
const tidy = s => s.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

async function decode(file) { // UTF-8, falling back to the usual Windows encoding
  const b = new Uint8Array(await file.arrayBuffer());
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return new TextDecoder('windows-1252').decode(b); }
}

export function parseCues(raw) {
  const sec = t => { const p = t.replace(',', '.').split(':').map(Number); return p.reduce((a, b) => a * 60 + b, 0); };
  const cues = []; let text = '';
  for (const block of raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split(/\n{2,}/)) {
    const lines = block.split('\n'), i = lines.findIndex(l => /-->/.test(l)); if (i < 0) continue;
    const m = lines[i].match(/([\d:.,]+)\s*-->\s*([\d:.,]+)/); if (!m) continue;
    const body = clean(lines.slice(i + 1).join(' ').replace(/<v(?:\.\S+)?\s+([^>]+)>/g, '$1: ').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' '));
    if (!body) continue;
    if (text) text += '\n';
    cues.push({ t: sec(m[1]), end: sec(m[2]), s: text.length }); text += body;
  }
  return { text, cues };
}

function htmlText(html) {
  const d = new DOMParser().parseFromString(html, 'text/html'); d.querySelectorAll('script,style,nav,noscript').forEach(x => x.remove());
  d.querySelectorAll('br').forEach(x => x.replaceWith('\n'));
  d.querySelectorAll('p,div,li,h1,h2,h3,h4,h5,h6,tr,blockquote,section,article').forEach(x => x.append('\n'));
  return d.body.textContent.split('\n').map(clean).join('\n');
}
export const webText = html => tidy(htmlText(html));
function rtfText(s) {
  const out = [], stack = []; let skip = false, uc = 1, eat = 0;
  const re = /\\([a-z]+)(-?\d+)? ?|\\'([0-9a-f]{2})|\\([^a-z])|([{}])|[\r\n]+|([^\\{}\r\n]+)/gi; let m;
  const cp = new TextDecoder('windows-1252');
  while ((m = re.exec(s))) {
    const [, word, num, hex, sym, brace, plain] = m;
    if (brace === '{') stack.push([skip, uc]); else if (brace) [skip, uc] = stack.pop() || [false, 1];
    else if (sym) { if (sym === '*') skip = true; else if (!skip) out.push(sym === '~' ? ' ' : sym === '_' ? '-' : /[\\{}]/.test(sym) ? sym : ''); }
    else if (word) {
      if (/^(fonttbl|colortbl|stylesheet|info|pict|header|footer|headerl|headerr|footerl|footerr|generator|themedata|listtable|listoverridetable|latentstyles|datastore)$/.test(word)) skip = true;
      else if (word === 'uc') uc = +num; else if (skip) continue;
      else if (word === 'u') { out.push(String.fromCharCode(+num < 0 ? +num + 65536 : +num)); eat = uc; }
      else if (word === 'par' || word === 'line' || word === 'row') out.push('\n'); else if (word === 'tab' || word === 'cell') out.push('\t');
      else if (word === 'emdash') out.push('—'); else if (word === 'endash') out.push('–');
      else if (/^[lr]quote$/.test(word)) out.push(word[0] === 'l' ? '‘' : '’'); else if (/^[lr]dblquote$/.test(word)) out.push(word[0] === 'l' ? '“' : '”');
    } else if (hex) { if (eat) eat--; else if (!skip) out.push(cp.decode(new Uint8Array([parseInt(hex, 16)]))); }
    else if (plain && !skip) { out.push(eat ? plain.slice(eat) : plain); eat = 0; }
  }
  return out.join('');
}
async function zipXml(file, pick, para) {
  await loadScript('vendor/jszip.min.js'); const z = await JSZip.loadAsync(file), parts = [];
  for (const n of pick(Object.keys(z.files))) {
    const x = new DOMParser().parseFromString(await z.file(n).async('string'), 'text/xml');
    parts.push([...x.getElementsByTagName('*')].filter(e => para.includes(e.nodeName)).map(e => clean(e.textContent)).filter(Boolean).join('\n'));
  }
  return parts.join('\n\n');
}

export async function pdfText(bytes) {
  const lib = await pdfjs(), doc = await lib.getDocument({ data: bytes }).promise, pages = []; let text = '';
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i), start = text.length;
    text += pageString(await page.getTextContent()).text + '\n';
    pages.push(start); page.cleanup();
  }
  await doc.destroy();
  return { text, pages };
}
// The viewer calls this too, so saved positions always match what is on screen.
export function pageString(content) {
  let text = ''; const at = [];
  for (const it of content.items) { if (it.str === undefined) continue; at.push(text.length); text += it.str; if (it.hasEOL) text += '\n'; }
  return { text, at };
}

function mediaLength(file, kind) {
  return new Promise((ok, no) => {
    const m = document.createElement(kind), url = URL.createObjectURL(file), done = v => { URL.revokeObjectURL(url); m.removeAttribute('src'); v instanceof Error ? no(v) : ok(v); };
    m.preload = 'metadata'; m.onerror = () => done(new Error(L`This browser cannot play that recording. Convert it to MP3 or MP4 first.`));
    m.onloadedmetadata = () => {
      if (isFinite(m.duration)) return done(m.duration);
      m.ondurationchange = () => isFinite(m.duration) && done(m.duration); m.currentTime = 1e8; // browser-made recordings carry no length
    };
    m.src = url;
  });
}

export async function importFile(file) {
  const e = ext(file.name), base = { name: file.name.replace(/\.[^.]+$/, ''), fileName: file.name };
  const asText = async (t, extra) => { const text = tidy(t); if (!text) throw new Error(L`No text was found in it.`); return { doc: { ...base, kind: 'text', text, ...extra }, blob: file }; };
  if (e === 'pdf') {
    const r = await pdfText(new Uint8Array(await file.arrayBuffer())).catch(x => { if (x?.load) throw x; throw new Error(x?.name === 'PasswordException' ? L`It is password protected. Save a copy without the password first.` : L`The PDF could not be read.`); });
    const scanned = !r.text.trim();
    return { doc: { ...base, kind: 'pdf', text: scanned ? '' : r.text, pages: r.pages, scanned }, blob: file, note: scanned ? L`${file.name} is a scan with no readable text. You can still tag regions of its pages.` : '' };
  }
  if (e === 'docx') { await loadScript('vendor/mammoth.min.js'); return asText((await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() })).value); }
  if (e === 'pptx') return asText(await zipXml(file, n => n.filter(x => /^ppt\/slides\/slide\d+\.xml$/.test(x)).sort((a, b) => a.match(/\d+/)[0] - b.match(/\d+/)[0]), ['a:p']));
  if (e === 'odt') return asText(await zipXml(file, n => n.filter(x => x === 'content.xml'), ['text:p', 'text:h']));
  if (e === 'rtf') return asText(rtfText(new TextDecoder('windows-1252').decode(await file.arrayBuffer())));
  if (e === 'html' || e === 'htm') return asText(htmlText(await decode(file)));
  if (e === 'vtt' || e === 'srt') { const c = parseCues(await decode(file)); if (!c.text) throw new Error(L`No captions were found in it.`); return { doc: { ...base, kind: 'text', ...c }, blob: file }; }
  if (IMAGE.includes(e)) return { doc: { ...base, kind: 'image' }, blob: file };
  if (AUDIO.includes(e) || VIDEO.includes(e)) { const kind = AUDIO.includes(e) ? 'audio' : 'video'; return { doc: { ...base, kind, duration: await mediaLength(file, kind) }, blob: file }; }
  if (e === 'doc' || e === 'ppt' || e === 'xls') throw new Error(L`Old .${e} files cannot be read. Open it in Office and save it as .${e}x.`);
  if (['txt', 'md', 'text', 'log', ''].includes(e) || file.type.startsWith('text/')) return asText(await decode(file));
  throw new Error(L`.${e} files are not supported.`);
}

export async function transcriptFrom(file) {
  if (['vtt', 'srt'].includes(ext(file.name))) return parseCues(await decode(file));
  return { text: (await importFile(file)).doc.text, cues: null };
}

// Spreadsheet -> { sheets: [{ name, headers, rows }] }
export async function readSheet(file) {
  const table = (name, grid) => {
    grid = grid.filter(r => r.some(c => c !== '')); if (!grid.length) return null;
    const w = Math.max(...grid.map(r => r.length)), seen = {};
    const headers = Array.from({ length: w }, (_, i) => { let n = clean(grid[0][i]) || L`Column ${i + 1}`; seen[n] = (seen[n] || 0) + 1; return seen[n] > 1 ? `${n} (${seen[n]})` : n; });
    return { name, headers, rows: grid.slice(1).map(r => headers.map((_, i) => r[i] ?? '')) };
  };
  if (ext(file.name) !== 'xlsx') {
    await loadScript('vendor/papaparse.min.js');
    const r = Papa.parse((await decode(file)).replace(/^\uFEFF/, ''), { skipEmptyLines: true });
    return [table(file.name, r.data.map(x => x.map(c => c.trim())))].filter(Boolean);
  }
  await loadScript('vendor/exceljs.min.js');
  const wb = new ExcelJS.Workbook(); try { await wb.xlsx.load(await file.arrayBuffer()); } catch { throw new Error(L`The spreadsheet could not be read.`); }
  const str = v => v == null ? '' : v instanceof Date ? v.toISOString().slice(0, 10) : typeof v === 'object' ? (v.richText ? v.richText.map(x => x.text).join('') : v.result !== undefined ? str(v.result) : v.text !== undefined ? str(v.text) : v.error ? '' : '') : String(v).trim();
  return wb.worksheets.map(ws => {
    const grid = []; ws.eachRow({ includeEmpty: false }, row => { const r = []; for (let i = 1; i <= ws.columnCount; i++) r.push(str(row.getCell(i).value)); grid.push(r); });
    return table(ws.name, grid);
  }).filter(Boolean);
}
export function guessColumns(t) { // long or varied text is material to tag; short repeated values are details
  return t.headers.map((_, i) => {
    const v = t.rows.map(r => r[i]).filter(Boolean); if (!v.length) return 'skip';
    const avg = v.reduce((a, b) => a + b.length, 0) / v.length; return avg > 40 ? 'text' : 'detail';
  });
}
export function sheetDocs(t, roles, nameCol, group) {
  return t.rows.map((r, i) => {
    const cols = t.headers.map((_, j) => j), textCols = cols.filter(j => roles[j] === 'text' && r[j]);
    if (!textCols.length) return null;
    const many = roles.filter(x => x === 'text').length > 1;
    return {
      name: nameCol >= 0 && r[nameCol] ? r[nameCol] : `${group} ${i + 1}`, kind: 'text', group,
      text: tidy(textCols.map(j => many ? `${t.headers[j]}\n${r[j]}` : r[j]).join('\n\n')),
      attrs: Object.fromEntries(cols.filter(j => roles[j] === 'detail' && r[j] !== '').map(j => [t.headers[j], r[j]])),
    };
  }).filter(Boolean);
}
