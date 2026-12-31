// Asks the browser to keep a copy of the program, so it opens without a connection. See tools/offline.py.
import { h } from './util.js';
import { L } from './i18n.js';
export const offlineNote = h('p', { class: 'small', role: 'status' });
let last = '';
const say = t => { last = t; offlineNote.textContent = t && L(t); };
export const retellOffline = () => say(last); // after the language changes

export async function startOffline(atHome) {
  const sw = navigator.serviceWorker; if (!sw || (location.hostname === 'localhost' && !location.search.includes('offline'))) return; // off while developing
  const had = !!sw.controller, ready = () => say('✓ Ready to use offline in this browser.');
  if (had) ready();
  sw.addEventListener('controllerchange', () => { ready(); if (had && atHome()) location.reload(); });
  try {
    const reg = await sw.register('sw.js', { updateViaCache: 'none' });
    if (reg.waiting && had && atHome()) reg.waiting.postMessage('update');
    if (!had && reg.installing) { const w = reg.installing; say('Saving a copy for offline use…'); w.addEventListener('statechange', () => { if (w.state === 'redundant') say(''); }); }
  } catch (e) { console.warn('Offline copy:', e); }
}
