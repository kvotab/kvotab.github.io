/* ==========================================================================
   SUDOKU - THE COPY FOR PLAYING WITHOUT A CONNECTION (sudoku-sw.js)

   The service worker of sudoku.html. It sits beside the page because a
   worker reaches only addresses at or under its own place, and the page
   registers it for the addresses that begin with /sudoku: the page itself
   (as /sudoku.html or /sudoku) and its folder. Other pages of the site are
   not its concern.

   Every request of the page for a file of this site goes to the network
   first, so that the page is always what the site has; what comes back is
   kept, and a file of an earlier version (the same address with another
   ?v=) is put out. With no network the copy kept answers; so it does when
   the network has said nothing in six seconds, and then, for half a
   minute, at once: on a network that takes the request and never answers
   (a hotspot with nothing behind it) the page comes up in six seconds, not
   in six for each round of files it asks for. Whatever the network does
   answer is kept still. The page puts in what it loaded before this worker
   was there, and the whole library when asked (Settings › Offline); both
   use the cache named below.
   ========================================================================== */
'use strict';

const CACHE = 'sudoku-v1';
const BASE = new URL('./', self.location).pathname;
const PAGE = new URL('./sudoku.html', self.location).href;
const isPage = (url) => url.pathname === BASE + 'sudoku.html' || url.pathname === BASE + 'sudoku';

self.addEventListener('install', () => { self.skipWaiting(); });
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('sudoku-') && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || req.headers.has('range')) return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  const page = req.mode === 'navigate' && isPage(url);
  const key = page ? PAGE : req.url;
  // the copy is taken before anything reads the answer
  const got = fetch(req).then((res) => ({ res, copy: res.ok && !res.redirected && res.type === 'basic' ? res.clone() : null }));
  e.waitUntil(got.then(({ copy }) => (copy ? keep(key, copy) : null), () => null));
  e.respondWith(answer(got, key));
});

// How long the network has to answer before the copy does, and how long
// after it has once been that slow the copy answers at once.
const WAIT = 6000;
const SLOW_FOR = 30000;
let slowAt = -Infinity;

// The network's answer; the copy kept when there is none, or when the
// network is silent past the wait and a copy is there; with no copy, the
// network's answer whenever it comes. An answer from the network ends the
// half minute of copies at once.
function answer(got, key) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const give = (res) => { if (!settled) { settled = true; resolve(res); } };
    const slow = Date.now() - slowAt < SLOW_FOR;
    const timer = setTimeout(() => {
      if (!slow) slowAt = Date.now();
      kept(key).then(give, () => { /* none kept: wait for the network */ });
    }, slow ? 0 : WAIT);
    got.then(({ res }) => { clearTimeout(timer); slowAt = -Infinity; give(res); }, (err) => {
      clearTimeout(timer);
      kept(key).then(give, () => { if (!settled) { settled = true; reject(err); } });
    });
  });
}

async function kept(key) {
  const hit = await (await caches.open(CACHE)).match(key, { ignoreVary: true });
  if (!hit) throw new TypeError('not kept: ' + key);
  return hit;
}

async function keep(key, res) {
  const cache = await caches.open(CACHE);
  await cache.put(key, res);
  const at = new URL(key);
  if (!at.search) return;
  for (const k of await cache.keys()) {
    const u = new URL(k.url);
    if (u.pathname === at.pathname && u.search !== at.search) await cache.delete(k);
  }
}
