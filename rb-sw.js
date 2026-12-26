/* ==========================================================================
   DATA BROWSER - THE COPY FOR WORK WITHOUT A NETWORK (rb-sw.js)

   The service worker of rb.html. It sits beside the page because a worker
   reaches only addresses at or under its own place; the page registers it for
   the addresses that begin with /rb (the page itself, as /rb.html or /rb, and
   its folder, where its own workers are), and no other page of the site is
   its concern.

   What is asked for is one of three things here, and nothing else is touched.

     The page      is asked for on the network first, as the browser asks for
                   any page (it may have the answer of ten minutes ago), so
                   that it is what the site has. With no network, or a server
                   in trouble, the copy kept answers. So it does when the
                   network has said nothing in four seconds, and then at once
                   for half a minute: on a network that takes a request and
                   never answers, the page comes up in four seconds.

     Its files     have their version in their address (?v=), and what lies at
                   such an address does not change: the copy kept answers at
                   once. One that is not kept is waited for; an earlier version
                   of it stands in only when the connection has gone, or the
                   server is in trouble and the file comes empty or not at all.
                   A typeface or a picture has no version, and goes as the page
                   does.

     The           come from other servers, at addresses with their version in
     libraries     them, and go as the page's files do. Whether one is what it
                   should be the browser finds out for itself, by the hash that
                   goes with the request.

   A data file is none of them, wherever it comes from: it goes by, and no copy
   of it is made.

   A page and its files belong together. A page that has come from the network
   is put beside the copy kept, as the next one, and takes its place when it
   has started and all of its files are here too (rb/js/rb-offline.js); not
   until then do the files go that only the earlier one used. Whoever loses
   the connection half way through a new version has the whole of the one
   before it. Both scripts use the caches named below.
   ========================================================================== */
'use strict';

const OWN = 'rb-v1';                  // the site's files
const LIB = 'rb-libraries';           // HDF5 and its plugins, the charts, zip files, the boxes that are dragged
const BASE = new URL('./', self.location).pathname;
const PAGE = new URL('./rb.html', self.location).href, NEXT = `${PAGE}?next`;
const FILES = /\.(?:js|css|svg|png|woff2?)$/;
const ELSEWHERE = /^https:\/\/(?:(?:cdn\.jsdelivr\.net\/npm|unpkg\.com)\/(?:h5wasm|h5wasm-plugins|plotly\.js-dist-min|jszip|sortablejs)@\d[^/?]*\/[^?]+|cdn\.plot\.ly\/plotly-\d[^/?]*\.js|cdnjs\.cloudflare\.com\/ajax\/libs\/jszip\/\d[^/?]*\/[^?]+)$/;
const WAIT = 4000;                    // ms the network has to answer in...
const SLOW_FOR = 30000;               // ...and how long the copy answers at once after it has not
let slowAt = -Infinity;

self.addEventListener('install', () => { self.skipWaiting(); });
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('rb-') && k !== OWN && k !== LIB) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || req.headers.has('range')) return;
  if (ELSEWHERE.test(req.url)) { e.respondWith(lasting(e, req, LIB)); return; }
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  const page = req.mode === 'navigate' && (url.pathname === `${BASE}rb.html` || url.pathname === `${BASE}rb`);
  // (the page asks what the site has of its files now, to compare: that is for the network)
  if (!page && (req.mode === 'navigate' || !FILES.test(url.pathname) || req.headers.has('x-rb-check'))) return;
  if (!page && url.searchParams.has('v')) { e.respondWith(lasting(e, req, OWN)); return; }
  // the copy is taken before anything reads the answer
  const got = fetch(req).then((res) => ({ res, copy: whole(res) ? res.clone() : null }));
  e.waitUntil(got.then(({ copy }) => (copy ? keep(OWN, page ? NEXT : req.url, copy) : null)).catch(() => null));
  e.respondWith(answer(got, page ? PAGE : req.url));
});

const whole = (res) => res.ok && !res.redirected && (res.type === 'basic' || res.type === 'cors');

/* The network's answer, or the copy kept when there is none, when the server says that it is in trouble or when the
   network is silent past the wait; with no copy, the network's answer whenever it comes. */
function answer(got, key) {
  return new Promise((resolve, reject) => {
    const copy = () => kept(OWN, key).then(resolve, () => { /* none kept: wait for the network */ });
    const early = Date.now() - slowAt < SLOW_FOR ? setTimeout(copy) : 0;
    const late = setTimeout(() => { slowAt = Date.now(); copy(); }, WAIT);
    const heard = () => { clearTimeout(early); clearTimeout(late); };
    got.then(({ res }) => {
      heard();
      if (key === PAGE) slowAt = -Infinity;   // (a picture may come out of what the browser itself has kept)
      if (res.status >= 500) kept(OWN, key).then(resolve, () => resolve(res));
      else resolve(res);
    }, (err) => {
      heard();
      kept(OWN, key).then(resolve, () => reject(err));
    });
  });
}

/* A file whose address tells its version. */
async function lasting(e, req, cache) {
  const copy = (any) => kept(cache, req.url, any).catch(() => null), hit = await copy(false);
  if (hit) return hit;
  let res = null, err = null;
  try { res = await fetch(req); } catch (x) { err = x; }
  const empty = res && whole(res) && cache === OWN && await size(res).catch(() => 0) === 0;
  if (res && whole(res) && !empty) { e.waitUntil(keep(cache, req.url, res.clone()).catch(() => null)); return res; }
  const other = cache === OWN && (!res || res.status >= 500 || empty) ? await copy(true) : null;
  if (other) return other;
  if (res) return res;
  throw err;
}

/* The copy of an address; with `any`, of the same file under another ?v= too. */
async function kept(cache, key, any) {
  const hit = await (await caches.open(cache)).match(key, { ignoreVary: true, ignoreSearch: !!any });
  if (!hit) throw new TypeError(`not kept: ${key}`);
  return hit;
}

/* An empty file is a mistake of the server's, and is not kept. */
const size = async (res) => (await res.clone().blob()).size;
async function keep(name, key, res) {
  const cache = await caches.open(name);
  if (await size(res)) await cache.put(key, res);
}
