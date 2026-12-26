/* ==========================================================================
   SUDOKU - WITHOUT A CONNECTION, AND AS AN APP (SU_OFFLINE)

   The page's part of the copy that sudoku-sw.js answers from when there is
   no network. After a start, warm() sees to it that all that this version is
   made of is kept (the page and its files); only then does the version take
   the place of the one before it, whose files go. The puzzles of the library
   come in as they are used, and all of them when asked (keep()).

     SU_OFFLINE.ready()             the browser can keep a copy
     SU_OFFLINE.register(extra)     the worker, and then warm(extra)
     SU_OFFLINE.warm(extra)         the copy made whole -> true when it is.
                                    extra: addresses that the page's own text
                                    does not name (the worker, the digits)
     SU_OFFLINE.count(urls)         how many of them are kept
     SU_OFFLINE.keep(urls, told)    keeps them, three at a time; told(n) as
                                    each comes -> how many could not be had
     SU_OFFLINE.newer(open)         whether the site has another version than
                                    the one that is open
     SU_OFFLINE.installed()         the page runs as an app of its own
     SU_OFFLINE.way()               how it is made one here: 'ask' (the
                                    browser has a question for it), 'ios',
                                    'mac' (by a menu of Safari's), or ''
     SU_OFFLINE.install()           the browser's question -> true for a yes, false for a no
                                    or where the browser will not ask
     SU_OFFLINE.onWay(fn)           told when way() has changed

   Nothing here draws or says anything.
   ========================================================================== */
const SU_OFFLINE = (() => {
  'use strict';

  const CACHE = 'sudoku-v1';                                                         // (as in sudoku-sw.js)
  const SITE = typeof location === 'undefined' ? null : new URL('./', location.href);
  const PAGE = SITE && new URL('./sudoku.html', SITE).href, NEXT = PAGE + '?next';
  const good = (r) => !!r && r.ok && !r.redirected;
  const full = (u) => new URL(u, SITE).href;
  const ready = () => typeof navigator !== 'undefined' && 'serviceWorker' in navigator && typeof caches !== 'undefined' && window.isSecureContext && location.protocol !== 'file:';

  // What a page's text names of the site's own files. The page that is open is
  // of the same version when it has all of those that tell their version.
  // (More than those is no matter: a script may have put one in.)
  const PART = /(?:src|href)="(\.\/[^"]+\.(?:js|css|svg|png|webmanifest)(?:\?[^"]*)?)"/g;
  const partsOf = (html) => [...String(html).matchAll(PART)].map((m) => m[1]);
  const sameParts = (html, open) => { const p = partsOf(html).filter((x) => /[?&]v=/.test(x)); return p.length > 0 && p.every((x) => open.has(x)); };
  const openParts = () => new Set([...document.querySelectorAll('script[src], link[href]')].map((e) => e.getAttribute('src') || e.getAttribute('href')));

  async function take(cache, urls, told) {
    const have = new Set((await cache.keys()).map((r) => r.url));
    const todo = urls.filter((u) => !have.has(u));
    let lost = 0;
    const one = async () => {
      while (todo.length) {
        const url = todo.shift();
        try {
          // (the worker, if it has this page by now, is told that the file is
          // written here: Safari keeps one twice that two write at once)
          const r = await fetch(url, { headers: { Accept: '*/*, x-sudoku/keep' } });
          if (!good(r) || !(await r.clone().blob()).size) throw new Error(`${url}: ${r.status}`);
          await cache.put(url, r);
          if (told) told(url);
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
  function warm(extra) {
    if (!warming) warming = fill(extra || []).finally(() => { warming = null; });
    return warming;
  }
  async function fill(extra) {
    const cache = await caches.open(CACHE), open = openParts();
    const same = async (r) => { r = await r; return good(r) && sameParts(await r.clone().text(), open) ? r : null; };
    const at = (key) => cache.match(key, { ignoreVary: true });
    const html = await same(at(NEXT)) || await same(at(PAGE)) || await same(fetch(PAGE, { cache: 'no-cache' }).catch(() => null));
    if (!html) return false;                          // (the site has a newer version by now: the next visit keeps that)
    const must = new Set([...partsOf(await html.clone().text()), ...extra].map(full));
    if (await take(cache, [...must])) return false;
    await cache.put(PAGE, html);
    await cache.delete(NEXT);
    // what else it has loaded (its letters and pictures) comes with it if it can
    const seen = performance.getEntriesByType('resource').map((e) => e.name)
      .filter((u) => u.startsWith(SITE.href) && !/\/sudoku-sw\.js$|\/sudoku(\.html)?([?#]|$)/.test(u));
    await take(cache, seen.filter((u) => !must.has(u)));
    // what only an earlier version used goes: the same file under another
    // address, and a script or a style that this one does not name
    const paths = new Map([...must].map((u) => [new URL(u).pathname, u]));
    for (const { url } of await cache.keys()) {
      const u = new URL(url);
      if (url === PAGE || must.has(url)) continue;
      if (paths.has(u.pathname) || (/\.(js|css)$/.test(u.pathname) && !seen.includes(url))) await cache.delete(url);
    }
    return true;
  }

  function register(extra) {
    if (!ready()) return Promise.resolve(false);
    return navigator.serviceWorker.register('./sudoku-sw.js', { scope: './sudoku' }).then(() => warm(extra));
  }

  async function count(urls) {
    const have = new Set((await (await caches.open(CACHE)).keys()).map((r) => r.url));
    return urls.filter((u) => have.has(full(u))).length;
  }
  async function keep(urls, told) { return take(await caches.open(CACHE), urls.map(full), told); }
  // The files of a kind (a pattern of the address without its version) that
  // are kept under another version than this one: how many went.
  async function drop(kind, version) {
    const cache = await caches.open(CACHE);
    let n = 0;
    for (const { url } of await cache.keys()) {
      const u = new URL(url);
      if (kind.test(u.pathname) && u.search !== version) { await cache.delete(url); n++; }
    }
    return n;
  }

  // (not past the network: with none, or a server in trouble, there is no newer version to load)
  async function newer() {
    const r = await fetch(PAGE, { cache: 'no-cache' });
    if (!good(r)) return false;
    const html = await r.text();
    return partsOf(html).length > 0 && !sameParts(html, openParts());
  }

  // ── As an app ─────────────────────────────────────────────────────────────

  let asked = null;
  const waiting = [];
  if (typeof window !== 'undefined') {
    window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); asked = e; waiting.forEach((fn) => fn()); });
    window.addEventListener('appinstalled', () => { asked = null; waiting.forEach((fn) => fn()); });
  }
  const installed = () => ['standalone', 'window-controls-overlay', 'fullscreen'].some((m) => matchMedia(`(display-mode: ${m})`).matches) || navigator.standalone === true;
  function way() {
    if (installed()) return '';
    if (asked) return 'ask';
    const ua = navigator.userAgent, apple = /AppleWebKit/.test(ua) && !/Chrome|Chromium|Edg|Android/.test(ua);
    // an iPad says that it is a Mac, and has fingers
    if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
    return apple && /Macintosh/.test(ua) && +(/Version\/(\d+)/.exec(ua) || [])[1] >= 17 ? 'mac' : '';
  }
  async function install() {
    if (!asked) return false;
    const e = asked;
    let yes = false;
    try {
      await e.prompt();
      asked = null;
      yes = (await e.userChoice).outcome === 'accepted';
    } catch (err) {
      // (a browser that will not ask just now may do so at another press)
      if (err.name !== 'NotAllowedError') asked = null;
    }
    waiting.forEach((fn) => fn());
    return yes;
  }

  return { CACHE, ready, register, warm, count, keep, drop, newer, installed, way, install, onWay: (fn) => { waiting.push(fn); }, partsOf, sameParts };
})();
if (typeof module !== 'undefined') module.exports = SU_OFFLINE;
