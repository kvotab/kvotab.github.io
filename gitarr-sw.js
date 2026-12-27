/* ==========================================================================
   GITARR - THE COPY FOR TUNING WITHOUT A CONNECTION (gitarr-sw.js)

   The service worker of gitarr.html. It sits beside the page because a
   worker reaches only addresses at or under its own place; the page
   registers it for the addresses that begin with /gitarr - the page itself
   (as /gitarr.html or /gitarr) and its folder - and no other page of the
   site is its concern.

   Every request of the page for a file of this site goes to the network
   first, so that the page is always what the site has. What comes back is
   kept, and an earlier version of the same file (another ?v=) is put out.
   With no network, or a server in trouble, the copy kept answers. So it does
   when the network has said nothing in four seconds, and then at once for
   half a minute: on a network that takes a request and never answers, the
   page comes up in four seconds and not in four for each round of files.
   Where the very file asked for is not kept but an earlier version of it is
   - the connection went between the page and its files - that one stands in.
   The page itself puts in what it loaded before this worker was there
   (gitarr.js, keepCopy); both use the cache named below.
   ========================================================================== */
'use strict';

const CACHE = 'gitarr-v1';
const BASE = new URL('./', self.location).pathname;
const PAGE = new URL('./gitarr.html', self.location).href;
const WAIT = 4000;            // ms the network has to answer in...
const SLOW_FOR = 30000;       // ...and how long the copy answers at once after it has not
let slowAt = -Infinity;

self.addEventListener('install', () => { self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('gitarr-') && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || req.headers.has('range')) return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  const page = req.mode === 'navigate' && (url.pathname === `${BASE}gitarr.html` || url.pathname === `${BASE}gitarr`);
  const key = page ? PAGE : req.url;
  // the copy is taken before anything reads the answer
  const got = fetch(req).then(res => ({ res, copy: res.ok && !res.redirected && res.type === 'basic' ? res.clone() : null }));
  e.waitUntil(got.then(({ copy }) => (copy ? keep(key, copy) : null), () => null));
  e.respondWith(answer(got, key));
});

/* The network's answer, or the copy kept when there is none, when the server
   says that it is in trouble or when the network is silent past the wait;
   with no copy, the network's answer whenever it comes. */
function answer(got, key) {
  return new Promise((resolve, reject) => {
    const copy = any => kept(key, any).then(resolve, () => { /* none kept: wait for the network */ });
    const early = Date.now() - slowAt < SLOW_FOR ? setTimeout(copy, 0, false) : 0;
    const late = setTimeout(() => { slowAt = Date.now(); copy(true); }, WAIT);
    const heard = () => { clearTimeout(early); clearTimeout(late); };
    got.then(({ res }) => {
      heard();
      if (key === PAGE) slowAt = -Infinity;   // (a file may come out of what the browser itself has kept)
      if (res.status >= 500) kept(key, true).then(resolve, () => resolve(res));
      else resolve(res);
    }, err => {
      heard();
      kept(key, true).then(resolve, () => reject(err));
    });
  });
}

/* The copy of an address; with `any`, else of the same file under another ?v=. */
async function kept(key, any) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(key, { ignoreVary: true }) || (any && await cache.match(key, { ignoreVary: true, ignoreSearch: true }));
  if (!hit) throw new TypeError(`not kept: ${key}`);
  return hit;
}

async function keep(key, res) {
  const cache = await caches.open(CACHE);
  await cache.put(key, res);
  const at = new URL(key);
  for (const k of await cache.keys()) {
    const u = new URL(k.url);
    if (u.pathname === at.pathname && u.search !== at.search) await cache.delete(k);
  }
}
