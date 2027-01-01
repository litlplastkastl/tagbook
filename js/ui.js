import { h, fill, add } from './util.js';
import { L, lang, LANGS } from './i18n.js';
export function toast(msg, { bad, action, onAction, ms } = {}) {
  const t = h('div', { class: 'toast' + (bad ? ' bad' : '') }, h('span', {}, msg), action && h('button', { onclick: () => { t.remove(); onAction(); } }, action), bad && h('button', { onclick: () => t.remove() }, L`Close`));
  document.getElementById('toasts').append(t); setTimeout(() => t.remove(), ms || (bad ? 14000 : 5000)); return t;
}
export const fail = e => { if (e?.name === 'AbortError') return; console.error(e); toast(e?.message || L`Something went wrong.`, { bad: true }); };
export const guard = fn => async (...a) => { try { return await fn(...a); } catch (e) { fail(e); } };

// Opens a dialog. body(form) fills it. Resolves to the value of read() on OK, or null on cancel.
export function dialog({ title, body, ok = L`OK`, cancel = L`Cancel`, danger, wide, read = () => true, check }) {
  return new Promise(done => {
    let out = null;
    const form = h('form', { method: 'dialog' }, h('h2', {}, title)), d = h('dialog', { class: wide ? 'wide' : '', 'aria-label': title }, form);
    add(form, body); const err = h('p', { style: { color: 'var(--bad)' }, role: 'alert' });
    form.append(err, h('div', { class: 'foot' }, cancel && h('button', { class: 'btn', type: 'button', onclick: () => d.close() }, cancel), ok && h('button', { class: 'btn ' + (danger ? 'danger' : 'primary'), type: 'submit' }, ok)));
    form.onsubmit = e => { e.preventDefault(); const bad = check?.(); if (bad) { err.textContent = bad; return; } out = read(); d.close(); };
    d.onclose = () => { d.remove(); done(out); }; document.body.append(d); d.showModal();
  });
}
export const confirmBox = (title, text, ok, danger = true) => dialog({ title, body: h('p', {}, text), ok, danger }).then(Boolean);
export async function prompt(title, label, value = '', { ok = L`Save`, help } = {}) {
  const i = h('input', { value, autofocus: true }); setTimeout(() => i.select());
  return dialog({ title, body: h('label', { class: 'field' }, label, i, help && h('span', { class: 'small' }, help)), ok, check: () => i.value.trim() ? '' : L`Type something first.`, read: () => i.value.trim() });
}
export const field = (label, el, help) => h('label', { class: 'field' }, label, el, help && h('span', { class: 'small' }, help));
export const check = (label, on, onchange, help) => { const i = h('input', { type: 'checkbox', checked: !!on, onchange: e => onchange?.(e.target.checked) }); const l = h('label', { class: 'check' }, i, h('span', {}, label, help && h('span', { class: 'small', style: { display: 'block' } }, help))); l.input = i; return l; };
export const select = (opts, value, onchange) => { const s = h('select', { onchange: e => onchange?.(e.target.value) }, opts.map(([v, t]) => h('option', { value: v }, t))); s.value = value ?? ''; return s; };
// The English / Español buttons. short: two-letter labels, for the crowded project bar.
export const langSwitch = (onpick, short) => h('div', { class: 'lang', role: 'group', 'aria-label': 'Language / Idioma' }, LANGS.map(([id, name]) => h('button', { type: 'button', lang: id, 'data-lang': id, title: short ? name : null, 'aria-label': short ? name : null, 'aria-pressed': String(id === lang), onclick: () => id !== lang && onpick(id) }, short ? id.toUpperCase() : name)));
export async function busy(btn, text, fn) { const old = [...btn.childNodes]; btn.disabled = true; fill(btn, text); try { return await fn(); } catch (e) { fail(e); } finally { btn.disabled = false; btn.replaceChildren(...old); } }
export const privacyNote = () => h('p', { class: 'small privacy' }, h('b', {}, L`Check for names first.`), ' ', L`This file will include any names or personal details in your documents, quotes and comments. Anyone who has it can open it, because it has no password.`);
