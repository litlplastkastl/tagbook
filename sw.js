// The CACHE and FILES lines are kept up to date by tools/offline.py. Do not edit those by hand.
// Keeps a complete copy of the program in the browser. Projects are never touched here.
const CACHE = 'tagbook-a8d23110d378', FILES = {
 "./": "sha256-Ozh9U9q5Z9c+EoZifqCRJ+QggfFAryDd8Cm27ZSfuhs=",
 "css/app.css": "sha256-GDT4EMfycrj06lTHlT2ARNETZokY5ibhQvgAnnZs5Pg=",
 "css/orbinivo.svg": "sha256-NOmZyMeKHU7+kXCCx3oFto12RAaQ0MtwQF3WYiYhMyI=",
 "js/ai.js": "sha256-HYHODmwP92qraAbYPJUtvvIjl3DUfS7l+KSXSq5o+sM=",
 "js/app.js": "sha256-UPIHnHYerk/tBJ7xOoncwQkr6A1rtDQA0JFG02OVh3Q=",
 "js/charts.js": "sha256-EzEQnWah3mosLPt8T45+H0WmI/VTxe1A+TE3I+bLRJs=",
 "js/cite.js": "sha256-cm3TH29NclFN+eh2DfFmKh3NbZBUqEaQD3k2ZvYdkwQ=",
 "js/clip.js": "sha256-0igdIdN4tG0WCMmnwoixR/8IMLZh23746hQLdZ/Az1M=",
 "js/excel.js": "sha256-BcnQxII55AuGZQG+2Wd0qJeUCLs5nirrmVHsoSXumq4=",
 "js/fix.js": "sha256-f+kxZLG8qQ3B+cRMRMmSD7i3hb17S9DcVDE2xbwsrhY=",
 "js/i18n.js": "sha256-KfNcEwl6P3JDtUGUdrPumHWPQCJ4bDiSQ/otFdrPhaE=",
 "js/importers.js": "sha256-QYnUfu2QqfyhFJ2qmQz6pRZDp+QZbqW06cq8EgbYSSA=",
 "js/offline.js": "sha256-QNwRMYjy7Q3iITmZrHpUwKOoQ4p62gFFEdJGBhWkW2U=",
 "js/report.js": "sha256-Q1qC9GKZ4LrRRGqQx5JWucjITg4fsyThIerFhAbPojo=",
 "js/sample.js": "sha256-ZJPNZH+pesys5pHfT8uWKD6DJgHKxWlw/3O0sOO1qK8=",
 "js/stats.js": "sha256-zzBTTMtk87tvJrRJ0WhOU3KiN5SAGMegOiOix0terWc=",
 "js/store.js": "sha256-6Bm+54g/ttnHGKNOMg0UEjelDeaAtu6ocrO2mt3tZEs=",
 "js/ui.js": "sha256-OzpFY5+mviIBENlwiZ+GiRWBjzRf1lwfPlB5WlamKlo=",
 "js/util.js": "sha256-HWLPl7uiW9uxtswye7cGaOgU665BmWVHQUCfCNjWeYw=",
 "js/viewer.js": "sha256-HYf4TV/77mHXlill4OSrUfZC0cGpK4NZ1MIk8CKBnC8=",
 "js/views.js": "sha256-ENlIXqUPWBa5KWvrEsEHBTOvBHvnAkJXSCmU+zIRe+s=",
 "js/write.js": "sha256-bo+PFiJP4YaryQG5eGAeAzDai9SbY4AorFe7Bwf4DIw=",
 "vendor/LICENSES.txt": "sha256-qe2eUjhTn1fWYDQ7fYYE8dkpXhDpewtNdn0KnwL+pms=",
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
