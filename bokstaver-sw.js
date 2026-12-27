/* ==========================================================================
   BOKSTÄVER: THE COPY FOR WRITING WITHOUT A CONNECTION (bokstaver-sw.js)

   The service worker of bokstaver.html. It lies beside the page because a
   worker reaches only addresses at or under its own place, and the page
   registers it for those that begin with /bokstaver: the page itself (as
   /bokstaver.html or /bokstaver) and its folder. Other pages of the site are
   none of its concern. The folder's own address, /bokstaver/, only leads on to
   the page (bokstaver/index.html), and the worker does that by itself.

   The page is asked for on the network first, so that it is always what the
   site has. With no network, or a server in trouble, the copy kept answers.
   So it does when the network has said nothing in four seconds, and then,
   for half a minute, at once: on a network that takes the request and never
   answers (a train, a hotspot with nothing behind it) the page comes up in
   four seconds.

   Its files have their version in their address (?v=), and what lies at such
   an address does not change: the copy kept answers at once. A copy more
   than a day old is compared with the site behind the writer's back, so that
   a file changed there without a new address is not kept for ever. Files
   with no version in their address are asked for as the page is.

   A page and its files belong together. A page that has come from the network
   is put beside the copy kept, as the next one, and takes its place when it
   has started and all of its files are here too (bokstaver/js/
   bokstaver-offline.js); not until then do the files go that only the earlier
   one used. Whoever loses the connection half way through a new version has
   the whole of the one before it. Both scripts use the cache named below.
   ========================================================================== */
'use strict';

const CACHE = 'bokstaver-v1';
const BASE = new URL('./', self.location).pathname;
const PAGE = new URL('./bokstaver.html', self.location).href, NEXT = PAGE + '?next';
const WAIT = 4000;                    // ms the network has to answer in...
const SLOW_FOR = 30000;               // ...and how long the copy answers at once after it has not
const DAY = 24 * 3600e3;
let slowAt = -Infinity;

self.addEventListener('install', () => { self.skipWaiting(); });
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('bokstaver-') && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || req.headers.has('range')) return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === 'navigate' && (url.pathname === BASE + 'bokstaver/' || url.pathname === BASE + 'bokstaver/index.html')) { e.respondWith(Response.redirect(PAGE + url.search)); return; }
  const its = url.pathname === BASE + 'bokstaver.html' || url.pathname === BASE + 'bokstaver';
  const page = its && req.mode === 'navigate';
  if (its && !page) return;            // (the page asks what the site has of it now: that is for the network)
  // (`reload`: asked for past every copy, by a page that a part of which did not arrive)
  if (!page && url.searchParams.has('v') && req.cache !== 'reload' && req.cache !== 'no-store') { e.respondWith(lasting(e, req)); return; }
  // the copy is taken before anything reads the answer
  const got = fetch(req).then((res) => ({ res, copy: whole(res) && !theirs(req) ? res.clone() : null }));
  e.waitUntil(got.then(({ copy }) => (copy ? keep(page ? NEXT : req.url, copy) : null)).catch(() => null));
  e.respondWith(answer(got, page ? PAGE : req.url));
});

const whole = (res) => res.ok && !res.redirected && res.type === 'basic';
// What the page fetches in order to keep it, it writes itself (bokstaver-offline.js says so in this header).
const theirs = (req) => (req.headers.get('accept') || '').includes('x-bokstaver/keep');

// The network's answer, or the copy kept when there is none, when the server
// says that it is in trouble, or when the network is silent past the wait;
// with no copy, the network's answer whenever it comes.
function answer(got, key) {
  return new Promise((resolve, reject) => {
    const copy = () => kept(key).then(resolve, () => { /* none kept: wait for the network */ });
    const early = Date.now() - slowAt < SLOW_FOR ? setTimeout(copy) : 0;
    const late = setTimeout(() => { slowAt = Date.now(); copy(); }, WAIT);
    const heard = () => { clearTimeout(early); clearTimeout(late); };
    got.then(({ res }) => {
      heard();
      if (key === PAGE) slowAt = -Infinity;   // (a picture may come out of what the browser itself has kept)
      if (res.status >= 500) kept(key).then(resolve, () => resolve(res));
      else resolve(res);
    }, (err) => {
      heard();
      kept(key).then(resolve, () => reject(err));
    });
  });
}

// A file whose address tells its version. One that is not kept is waited
// for, and no other version of it stands in: the page says what is missing,
// and loaded again it is the earlier version, whole.
async function lasting(e, req) {
  const hit = await kept(req.url).catch(() => null);
  if (hit) {
    const at = Date.parse(hit.headers.get('date') || '');
    if (Date.now() - at > DAY) e.waitUntil(fetch(req.url, { cache: 'no-cache' }).then((res) => (whole(res) ? keep(req.url, res) : null)).catch(() => null));
    return hit;
  }
  const res = await fetch(req);
  if (whole(res) && !theirs(req)) e.waitUntil(keep(req.url, res.clone()).catch(() => null));
  return res;
}

async function kept(key) {
  const cache = await caches.open(CACHE);
  // (a page that has not taken its place yet is better than none)
  const hit = await cache.match(key, { ignoreVary: true }) || (key === PAGE ? await cache.match(NEXT, { ignoreVary: true }) : null);
  if (!hit) throw new TypeError('not kept: ' + key);
  return hit;
}

// An empty file is a mistake of the server's, and is not kept. One that is
// being written is not written a second time: Safari would have it twice.
const writing = new Set();
async function keep(key, res) {
  if (writing.has(key)) return;
  writing.add(key);
  try {
    const cache = await caches.open(CACHE);
    if ((await res.clone().blob()).size) await cache.put(key, res);
  } finally { writing.delete(key); }
}
