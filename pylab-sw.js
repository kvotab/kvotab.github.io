/* ==========================================================================
   PYLAB - THE COPY FOR WORK WITHOUT A NETWORK (pylab-sw.js)

   The service worker of pylab.html. It sits beside the page because a worker
   reaches only addresses at or under its own place; the page registers it for
   the addresses that begin with /pylab (the page itself, as /pylab.html or
   /pylab, and its folder, where its own workers are), and no other page of the
   site is its concern.

   The page is asked for on the network first, so that it is always what the
   site has. With no network, or a server in trouble, the copy kept answers.
   So it does when the network has said nothing in four seconds, and then at
   once for half a minute: on a network that takes a request and never
   answers, the page comes up in four seconds.

   Its files have their version in their address (?v=), and what lies at such
   an address does not change: the copy kept answers at once, and Python's
   start asks the network for nothing. One that is not kept is waited for; an
   earlier version of it stands in only when the connection has gone. The same
   holds for Python itself, its packages and the maps' coastlines, which come
   from addresses with their version in them on another server.

   A page and its files belong together. A page that has come from the network
   is put beside the copy kept, as the next one, and takes its place when it
   has started and all of its files are here too (pylab/js/pylab-offline.js);
   not until then do the files go that only the earlier one used. Whoever loses
   the connection half way through a new version has the whole of the one
   before it. Both scripts use the caches named below.
   ========================================================================== */
'use strict';

const OWN = 'pylab-v1';               // the site's files
const LIB = 'pylab-python';           // Python, its packages, the coastlines
const BASE = new URL('./', self.location).pathname;
const PAGE = new URL('./pylab.html', self.location).href, NEXT = `${PAGE}?next`;
const ELSEWHERE = /^https:\/\/cdn\.jsdelivr\.net\/(pyodide\/v[^/]+|gh\/nvkelso\/natural-earth-vector@v[^/]+)\//;
const WAIT = 4000;                    // ms the network has to answer in...
const SLOW_FOR = 30000;               // ...and how long the copy answers at once after it has not
let slowAt = -Infinity;

self.addEventListener('install', () => { self.skipWaiting(); });
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('pylab-') && k !== OWN && k !== LIB) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || req.headers.has('range')) return;
  if (ELSEWHERE.test(req.url)) { e.respondWith(lasting(e, req, LIB)); return; }
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  const page = req.mode === 'navigate' && (url.pathname === `${BASE}pylab.html` || url.pathname === `${BASE}pylab`);
  // (the page asks for itself, and for what the site has of its files now, to compare: that is for the network)
  if (!page && (url.pathname === new URL(PAGE).pathname || req.headers.has('x-pylab-check'))) return;
  if (url.searchParams.has('v') && !page) { e.respondWith(lasting(e, req, OWN)); return; }
  // the copy is taken before anything reads the answer
  const got = fetch(req).then((res) => ({ res, copy: whole(res) && !theirs(req) ? res.clone() : null }));
  e.waitUntil(got.then(({ copy }) => (copy ? keep(OWN, page ? NEXT : req.url, copy) : null)).catch(() => null));
  e.respondWith(answer(got, page ? PAGE : req.url));
});

const whole = (res) => res.ok && !res.redirected && (res.type === 'basic' || res.type === 'cors');
/* What the page fetches in order to keep it, it writes itself (pylab-offline.js says so in this header). */
const theirs = (req) => (req.headers.get('accept') || '').includes('x-pylab/keep');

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
      if (key === PAGE) slowAt = -Infinity;   // (a file may come out of what the browser itself has kept)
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
  if (res && whole(res)) {
    if (!theirs(req)) e.waitUntil(keep(cache, req.url, res.clone()).catch(() => null));
    return res;
  }
  const other = cache === OWN && (!res || res.status >= 500) ? await copy(true) : null;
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

/* An empty file is a mistake of the server's, and is not kept. One that is being written is not written a second time:
   Safari would have it twice. */
const writing = new Set();
async function keep(name, key, res) {
  if (writing.has(key)) return;
  writing.add(key);
  try {
    const cache = await caches.open(name);
    if ((await res.clone().blob()).size) await cache.put(key, res);
  } finally { writing.delete(key); }
}
