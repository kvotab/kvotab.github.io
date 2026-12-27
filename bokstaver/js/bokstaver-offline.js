/* ==========================================================================
   BOKSTÄVER: WITHOUT A CONNECTION, AND AS AN APP

   The page's part of the copy that bokstaver-sw.js answers from when there is
   no network. After a start warm() sees to it that all that this version is
   made of is kept, the page and its files; only then does the version take
   the place of the one before it, whose files go.

     ready()       the browser can keep a copy
     register()    the worker, and then the copy made whole: true when it is
     newer()       whether the site has another version than the one that is
                   open: a tablet may have had it open for weeks
     installed()   the page runs as an app of its own
     way()         how it is made one here: 'ask' (the browser has a question
                   for it), 'ios' or 'mac' (by a menu of Safari's), or ''
     install()     the browser's question: true for a yes
     onWay(fn)     told when way() has changed

   Nothing here draws or says anything. partsOf() and sameParts() need no
   page: Node runs them in tests/test-offline.js.
   ========================================================================== */
(function (root) {
  'use strict';

  const node = typeof module !== 'undefined' && module.exports;
  const CACHE = 'bokstaver-v1';                                                      // as in bokstaver-sw.js
  const SITE = node ? null : new URL('./', location.href), PAGE = SITE && new URL('./bokstaver.html', SITE).href, NEXT = PAGE + '?next';
  const good = r => !!r && r.ok && !r.redirected, full = u => new URL(u, SITE).href;
  const ready = () => 'serviceWorker' in navigator && typeof caches !== 'undefined' && window.isSecureContext && location.protocol !== 'file:';

  /*
    What a page's text names of the site's own files. The page that is open is
    of the same version when it has all of those that tell their version; more
    than those is no matter, a script may have put one in.
  */
  const PART = /(?:src|href)="(\.\/[^"]+\.(?:js|css|svg|png|webmanifest)(?:\?[^"]*)?)"/g;
  const partsOf = html => [...String(html).matchAll(PART)].map(m => m[1]);
  const sameParts = (html, open) => { const p = partsOf(html).filter(x => /[?&]v=/.test(x)); return p.length > 0 && p.every(x => open.has(x)); };
  const openParts = () => new Set([...document.querySelectorAll('script[src], link[href]')].map(e => e.getAttribute('src') || e.getAttribute('href')));

  /** Keeps these files, three at a time: how many could not be had. The worker is told by a header that the file is written here: Safari keeps one twice that two write at once. */
  async function take(cache, urls) {
    const have = new Set((await cache.keys()).map(r => r.url)), todo = urls.filter(u => !have.has(u));
    let lost = 0;
    const one = async () => {
      while (todo.length) {
        const url = todo.shift();
        try {
          const r = await fetch(url, { headers: { Accept: '*/*, x-bokstaver/keep' } });
          if (!good(r) || !(await r.clone().blob()).size) throw new Error(`${url}: ${r.status}`);
          await cache.put(url, r);
        } catch (e) {
          if (e && e.name === 'QuotaExceededError') throw e;
          lost++;
        }
      }
    };
    await Promise.all([one(), one(), one()]);
    return lost;
  }

  let warming = null;
  const warm = () => warming || (warming = fill().finally(() => { warming = null; }));
  async function fill() {
    const cache = await caches.open(CACHE), open = openParts(), at = key => cache.match(key, { ignoreVary: true });
    const same = async r => { r = await r; return good(r) && sameParts(await r.clone().text(), open) ? r : null; };
    const html = await same(at(NEXT)) || await same(at(PAGE)) || await same(fetch(PAGE, { cache: 'no-cache' }).catch(() => null));
    if (!html) return false;                          // the site has a newer version by now: the next visit keeps that
    const must = new Set(partsOf(await html.clone().text()).map(full));
    if (await take(cache, [...must])) return false;
    await cache.put(PAGE, html);
    await cache.delete(NEXT);
    // What else it has loaded, its letters and pictures, comes with it if it can.
    const seen = performance.getEntriesByType('resource').map(e => e.name).filter(u => u.startsWith(SITE.href) && !/\/bokstaver-sw\.js$|\/bokstaver(\.html)?([?#]|$)/.test(u));
    await take(cache, seen.filter(u => !must.has(u)));
    // What only an earlier version used goes: the same file under another address, and a script or a style that this one does not name.
    const paths = new Set([...must].map(u => new URL(u).pathname));
    for (const { url } of await cache.keys()) {
      const { pathname } = new URL(url);
      if (url !== PAGE && !must.has(url) && (paths.has(pathname) || (/\.(js|css)$/.test(pathname) && !seen.includes(url)))) await cache.delete(url);
    }
    return true;
  }

  const register = () => (ready() ? navigator.serviceWorker.register('./bokstaver-sw.js', { scope: './bokstaver' }).then(warm) : Promise.resolve(false));

  /** With no network, or a server in trouble, there is no newer version to load. */
  async function newer() {
    const r = await fetch(PAGE, { cache: 'no-cache' });
    if (!good(r)) return false;
    const html = await r.text();
    return partsOf(html).length > 0 && !sameParts(html, openParts());
  }

  // ── As an app ────────────────────────────────────────────────────────────

  let asked = null;
  const waiting = [], tell = () => waiting.forEach(fn => fn());
  if (!node) {
    window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); asked = e; tell(); });
    window.addEventListener('appinstalled', () => { asked = null; tell(); });
  }
  const installed = () => ['standalone', 'window-controls-overlay', 'fullscreen'].some(m => matchMedia(`(display-mode: ${m})`).matches) || navigator.standalone === true;
  function way() {
    if (installed()) return '';
    if (asked) return 'ask';
    const ua = navigator.userAgent, safari = /AppleWebKit/.test(ua) && !/Chrome|Chromium|Edg|Android/.test(ua);
    // An iPad says that it is a Mac, and has fingers.
    if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
    return safari && /Macintosh/.test(ua) && +(/Version\/(\d+)/.exec(ua) || [])[1] >= 17 ? 'mac' : '';
  }
  async function install() {
    if (!asked) return false;
    const e = asked;
    let yes = false;
    try { await e.prompt(); asked = null; yes = (await e.userChoice).outcome === 'accepted'; } catch (err) { if (err.name !== 'NotAllowedError') asked = null; } // one that will not ask just now may do so at another press
    tell();
    return yes;
  }

  const api = { CACHE, ready, register, warm, newer, installed, way, install, onWay: fn => { waiting.push(fn); }, partsOf, sameParts };
  if (node) module.exports = api;
  root.BK_OFFLINE = api;
})(typeof window !== 'undefined' ? window : globalThis);
