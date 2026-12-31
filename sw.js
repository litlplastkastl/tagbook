// Made by tools/offline.py. Do not edit app/sw.js by hand.
// Keeps a complete copy of the program in the browser. Projects are never touched here.
const CACHE = 'tagbook-3259bf984128', FILES = {
 "css/app.css": "sha256-+W0PVX8YnQ50GtESSyOzz8pYKErVMq2baPHun+r6vgk=",
 "./": "sha256-kzF9yJA1NJ7u+ffKdONDARBvMib2590dJrcXwQeFLc8=",
 "js/ai.js": "sha256-ceib7HqJWlYuJoAcuoT3XkcW0MmtLbvFY956RULdndA=",
 "js/app.js": "sha256-Wg6nPHiVTxcXhHP/ucE5VST1KXOLpBv0MOpxjSKEaKs=",
 "js/charts.js": "sha256-gfA5pXydFLeDe2u8GheEzW6E6Efrtr/43NrIYYLtHGY=",
 "js/excel.js": "sha256-M4/64rqf59SiVzC/Yp97VjVg0RPQ16De1BLi8rvrwZU=",
 "js/importers.js": "sha256-8a015NtG/VZEbMKSSjxpl3uN/debV4J8ZHLALacVArM=",
 "js/offline.js": "sha256-guI/MWS5WYQjkOSWhpoOWf24/HoReTgkn1GZ8M6USLQ=",
 "js/report.js": "sha256-t25RHk2QB6tUzD8tbJ0kwM2/ZzRLxFpLzYOot5E9Xco=",
 "js/sample.js": "sha256-Ayt9jiLogHZzSZFTJgG9KUfhoXG6MRMh4YDklkvSs/s=",
 "js/stats.js": "sha256-zzBTTMtk87tvJrRJ0WhOU3KiN5SAGMegOiOix0terWc=",
 "js/store.js": "sha256-Nc6PxlkD8Eq6zFyWWE4NiJAdlZd8OP2WWdr4XU14VQA=",
 "js/ui.js": "sha256-5A5dEaw5rqUM2J83UQIkw0ZP/9mW9Kwepzff13fY8WU=",
 "js/util.js": "sha256-mSOjzEWBQdNderfP85D68z6hCwZIIFSk4kZLIygezNk=",
 "js/viewer.js": "sha256-TVZ06WCLyPuLAelXhX0SuKfIpOJmsA+noZSimGpjcQk=",
 "js/views.js": "sha256-EH3R9SaZbCv9DZRRRjq+vDsw0w2SSuvgJLsEIerMe6c=",
 "vendor/anthropic.mjs": "sha256-ikZt8tJwe8w3el0PD/e3R9KJbej0B4qydJuNPVG9paA=",
 "vendor/docx.umd.js": "sha256-aE51O9eNHOZeIKr0wCYvyeS9YPYb+L/9dTHqH9KJW+0=",
 "vendor/exceljs.min.js": "sha256-fknaaFiOJQ27i7oZDSyqirN4fMAoS9odiy+AXE33Qsk=",
 "vendor/jszip.min.js": "sha256-rMfkFFWoB2W1/Zx+4bgHim0WC7vKRVrq6FTeZclH1Z4=",
 "vendor/mammoth.min.js": "sha256-Kgwk1Bm4trMHssWdytmsBF70PCn9sj87Dy6C1bCSh/4=",
 "vendor/papaparse.min.js": "sha256-uOhwxdKyl3LxDJ+pppPIuJaqyFQO1nAePMYwTGg/69s=",
 "vendor/pdf.min.mjs": "sha256-J/wqBXoA+SpDNK0G4X29clmRKVTp+392QAvMpf0ZCpw=",
 "vendor/pdf.worker.min.mjs": "sha256-G6oYRMicgKWyeXyRbnWrKSVL5G2OnLU8tjZNeq2EvjY="
};
const at = name => new URL(name, registration.scope).href, known = new Set(Object.keys(FILES).map(at));

// All or nothing: a missing or half-published file fails its fingerprint, and the browser tries again on a later visit.
self.addEventListener('install', e => e.waitUntil((async () => {
  const got = await Promise.all(Object.entries(FILES).map(async ([name, integrity]) => {
    const r = await fetch(at(name), { integrity, cache: 'reload' }); if (!r.ok) throw new Error(`${name}: ${r.status}`); return [at(name), r];
  }));
  const c = await caches.open(CACHE); await Promise.all(got.map(([u, r]) => c.put(u, r)));
})()));

self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('tagbook-') && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));

// A new version takes over only when a single Tagbook tab is open, so no tab ever mixes two versions.
self.addEventListener('message', e => {
  if (e.data === 'update') e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(all => {
    if (all.filter(c => c.url.startsWith(registration.scope)).length <= 1) return self.skipWaiting();
  }));
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url); u.search = u.hash = ''; const key = u.href === at('index.html') ? at('./') : u.href;
  if (known.has(key)) e.respondWith(caches.open(CACHE).then(c => c.match(key)).then(r => r || fetch(e.request)));
});
