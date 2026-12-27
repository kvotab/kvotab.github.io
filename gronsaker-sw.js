/* ==========================================================================
   GRÖNSAKSLANDET - THE COPY FOR A KITCHEN WITHOUT A CONNECTION
   (gronsaker-sw.js)

   The service worker of gronsaker.html. It sits beside the page because a
   worker reaches only addresses at or under its own place; the page
   registers it for the addresses that begin with /gronsaker - the page itself
   (as /gronsaker.html or /gronsaker) and its folder - and no other page of the
   site is its concern.

   The page is asked for on the network first, so that it is always what the
   site has. With no network, or a server in trouble, the copy kept answers.
   So it does when the network has said nothing in four seconds, and then at
   once for half a minute: on a network that takes a request and never
   answers, the page comes up in four seconds.

   Its files have their version in their address (?v=), and what lies at such
   an address never changes: the copy kept is as good as the network's and
   answers at once. One that is not kept is waited for, however long it takes:
   an earlier version of it stands in only when the connection has gone. And a
   page that has not come whole asks for its files anew, past the copies: one
   of them may have been kept broken.

   A page and its files belong together. A page that has come from the network
   is put beside the copy kept, as the next one, and takes its place when all
   of its files are here too (gronsaker-boxes.js, keepCopy); not until then do
   the files go that only the earlier one used. Whoever loses the connection
   half way through a new version still has the whole of the one before it.
   Both scripts use the cache named below.
   ========================================================================== */
'use strict';

const CACHE = 'gronsaker-v1';
const BASE = new URL('./', self.location).pathname;
const PAGE = new URL('./gronsaker.html', self.location).href, NEXT = `${PAGE}?next`;
const WAIT = 4000;            // ms the network has to answer in...
const SLOW_FOR = 30000;       // ...and how long the copy answers at once after it has not
let slowAt = -Infinity;

self.addEventListener('install', () => { self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('gronsaker-') && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || req.headers.has('range')) return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  const page = req.mode === 'navigate' && (url.pathname === `${BASE}gronsaker.html` || url.pathname === `${BASE}gronsaker`);
  if (!page && url.pathname === new URL(PAGE).pathname) return;       // the page asks for itself, to keep it
  if (url.searchParams.has('v') && !page) { e.respondWith(lasting(e, req)); return; }
  // the copy is taken before anything reads the answer
  const got = fetch(req).then(res => ({ res, copy: whole(res) ? res.clone() : null }));
  e.waitUntil(got.then(({ copy }) => (copy ? keep(page ? NEXT : req.url, copy) : null)).catch(() => null));
  e.respondWith(answer(got, page ? PAGE : req.url));
});

const whole = res => res.ok && !res.redirected && res.type === 'basic';

/* The network's answer, or the copy kept when there is none, when the server
   says that it is in trouble or when the network is silent past the wait;
   with no copy, the network's answer whenever it comes. */
function answer(got, key) {
  return new Promise((resolve, reject) => {
    const copy = () => kept(key).then(resolve, () => { /* none kept: wait for the network */ });
    const early = Date.now() - slowAt < SLOW_FOR ? setTimeout(copy) : 0;
    const late = setTimeout(() => { slowAt = Date.now(); copy(); }, WAIT);
    const heard = () => { clearTimeout(early); clearTimeout(late); };
    got.then(({ res }) => {
      heard();
      if (key === PAGE) slowAt = -Infinity;      // (a picture may come out of what the browser itself has kept, and says nothing of the network)
      if (res.status >= 500) kept(key).then(resolve, () => resolve(res));
      else resolve(res);
    }, err => {
      heard();
      kept(key).then(resolve, () => reject(err));
    });
  });
}

/* A file whose address tells its version. */
async function lasting(e, req) {
  const anew = req.cache === 'reload', copy = any => kept(req.url, any).catch(() => null), hit = anew ? null : await copy(false);
  if (hit) return hit;
  let res = null, err = null;
  try { res = await fetch(req); } catch (x) { err = x; }
  if (res && whole(res)) {
    const put = keep(req.url, res.clone()).catch(() => null);
    // (Whoever asked for it anew loads the page again as soon as it has come, and then it has to lie here.)
    if (anew) await put; else e.waitUntil(put);
    return res;
  }
  const other = !anew && (!res || res.status >= 500) ? await copy(true) : null;
  if (other) return other;
  if (res) return res;
  throw err;
}

/* The copy of an address; with `any`, of the same file under another ?v= too. */
async function kept(key, any) {
  const hit = await (await caches.open(CACHE)).match(key, { ignoreVary: true, ignoreSearch: !!any });
  if (!hit) throw new TypeError(`not kept: ${key}`);
  return hit;
}

/* An empty file is a mistake of the server's, and is not kept. */
async function keep(key, res) {
  const cache = await caches.open(CACHE);
  if ((await res.clone().blob()).size) await cache.put(key, res);
}
