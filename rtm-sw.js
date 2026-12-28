/* ==========================================================================
   REACTIVE TRANSPORT - THE COPY FOR WORK WITHOUT A NETWORK (rtm-sw.js)

   The service worker of rtm.html. It sits beside the page because a worker
   reaches only addresses at or under its own place; the page registers it for
   the addresses that begin with /rtm (the page itself, as /rtm.html or /rtm,
   and its folder, where its own workers are), and no other page of the site
   is its concern.

   What is asked for is one of three things here, and nothing else is touched.

     The page       is asked for on the network first, as the browser asks for
                    any page, so that it is what the site has. With no network,
                    or a server in trouble, the copy kept answers. So it does
                    when the network has said nothing in four seconds, and then
                    at once for half a minute: on a network that takes a request
                    and never answers, the page comes up in four seconds.

     Its files      have their version in their address (?v=, or a number in
                    the name), and what lies at such an address does not change:
                    the copy kept answers at once. One that is not kept is
                    waited for, and is not kept here either: the page does
                    that, when it has seen that the site still has its version
                    of the page, and not another whose files lie at the same
                    addresses. One that does not come, or comes empty, is said
                    to have failed; and the page, loaded again in the next half
                    minute, is then the copy kept, which has all of its files,
                    whatever the network says. Another version of the file never
                    stands in for it: scripts of two versions of the page are
                    not made to work together.

     Its other      a typeface, a picture, a module of another page's that says
     files          no version: the network first, as the page.

   A page and its files belong together. A page that has come from the network
   is put beside the copy kept, as the next one, and takes its place when it has
   started and its files are here too (rtm/js/rtm-ui-offline.js, which keeps
   them); not until then do the files go that only the earlier one used, and
   not while the page is open in another tab, which may be the earlier one.
   Whoever loses the connection half way through a new version has the whole of
   the one before it.
   ========================================================================== */
'use strict';

const COPY = 'rtm-v1';                // (as in rtm/js/rtm-store.js)
const BASE = new URL('./', self.location).pathname;
const PAGE = new URL('./rtm.html', self.location).href, NEXT = `${PAGE}?next`;
const FILES = /\.(?:js|css|svg|png|webp|woff2|webmanifest)$/;
const WAIT = 4000;                    // ms the network has to answer in...
const SLOW_FOR = 30000;               // ...and how long the copy answers at once after it has not
let slowAt = -Infinity;
const failing = new Map();            // the files with a version that did not come, or are long on their way: address → since when
const broken = () => [...failing.values()].some((at) => Date.now() - at < SLOW_FOR);

self.addEventListener('install', () => { self.skipWaiting(); });
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('rtm-') && k !== COPY) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || req.headers.has('range')) return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // What the page asks for in order to keep it, or to compare it with what is kept, is for the network.
  if (req.headers.has('x-rtm-copy')) return;
  const page = req.mode === 'navigate' && isPage(url);
  if (!page && (req.mode === 'navigate' || !FILES.test(url.pathname))) return;
  if (!page && (url.searchParams.has('v') || /-\d+(?:\.\d+)+\./.test(url.pathname))) { e.respondWith(lasting(req)); return; }
  // (the copy is taken before anything reads the answer)
  const got = fetch(req).then((res) => ({ res, copy: whole(res) ? res.clone() : null }));
  e.waitUntil(got.then(({ copy }) => (copy ? keep(page ? NEXT : req.url, copy) : null)).catch(() => null));
  const given = () => answer(got, page ? PAGE : req.url);
  e.respondWith(page && broken() ? kept(PAGE).catch(given) : given());
});

/* What only an earlier version of the page used goes, when the page is open in one tab alone: `stay`, the addresses that do not
   go, and `only`, the files whose other versions do; without it whatever does not stay goes. */
self.addEventListener('message', (e) => {
  const { type, stay, only } = e.data || {};
  if (type !== 'tidy') return;
  e.waitUntil((async () => {
    const open = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).filter(({ url }) => isPage(new URL(url)));
    const cache = open.length < 2 && await theCopy();
    if (!cache) return;
    const stays = new Set([PAGE, NEXT, ...stay]), paths = only && new Set(only);
    for (const { url } of await cache.keys()) {
      if (!stays.has(url) && (!paths || paths.has(new URL(url).pathname))) await cache.delete(url);
    }
  })());
});

const isPage = (url) => url.pathname === `${BASE}rtm.html` || url.pathname === `${BASE}rtm`;
const whole = (res) => res.ok && !res.redirected && res.type === 'basic';

/* The network's answer, or the copy kept when there is none, when the server says that it is in trouble or when the
   network is silent past the wait; with no copy, the network's answer whenever it comes. */
function answer(got, key) {
  return new Promise((resolve, reject) => {
    const instead = () => kept(key).then(resolve, () => { /* none kept: wait for the network */ });
    const early = Date.now() - slowAt < SLOW_FOR ? setTimeout(instead) : 0;
    const late = setTimeout(() => { slowAt = Date.now(); instead(); }, WAIT);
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

/* A file whose address tells its version. */
async function lasting(req) {
  const hit = await kept(req.url).catch(() => null);
  if (hit) return hit;
  // One long on its way counts as one that does not come, until it does: whoever loads the page again has the copy.
  const fails = () => failing.set(req.url, Date.now());
  const late = setTimeout(fails, WAIT);
  const res = await fetch(req).catch(() => null);
  const there = !!res && whole(res) && await size(res).catch(() => 0) > 0;
  clearTimeout(late);
  if (there) {
    failing.delete(req.url);
    return res;
  }
  fails();
  return res && !res.ok ? res : Response.error();
}

/* The copy, once the page has made one: whoever wants none has it taken away (rtm-ui-offline.js), and it is not begun again here. */
const theCopy = async () => ((await caches.has(COPY)) ? caches.open(COPY) : null);

/* What is kept of an address. */
async function kept(key) {
  const cache = await theCopy(), hit = cache && await cache.match(key, { ignoreVary: true });
  if (!hit) throw new TypeError(`not kept: ${key}`);
  return hit;
}

/* An empty file is a mistake of the server's, and is not kept. One that is being written is not written a second time:
   Safari would have it twice. */
const size = async (res) => (await res.clone().blob()).size;
const writing = new Set();
async function keep(key, res) {
  if (writing.has(key)) return;
  writing.add(key);
  try {
    const cache = await theCopy();
    if (cache && await size(res)) await cache.put(key, res);
  } finally { writing.delete(key); }
}
