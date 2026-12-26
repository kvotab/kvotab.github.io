/* ==========================================================================
   PYLAB.HTML: WITHOUT A NETWORK, AND AS AN APP

   The page's part of the copy that pylab-sw.js answers from when there is no
   network. After a start this script sees to it that all that this version is
   made of is kept (the page and its files, the interpreter, Python, NumPy and
   SciPy); only then does the version take the place of the one before it, whose
   files go. All of Help is kept too when somebody asks for it, or has installed
   the page as an app. It is done over https only: a server on one's own
   computer has no use for a copy (the setting `offline` in the browser's
   storage turns it on there, for the tests).

   The files behind an address with a version in it are taken from the copy
   without asking the site. Once a day they are compared with what the site has
   under the same addresses, so that a file changed there without a new address
   is not kept for ever.

     PL.offline.start(app)     once Python is there: keeps the copy, and looks
                               now and then whether the site has a newer version
     PL.offline.part(...)      the part "Without a network" of Files and Storage
     PL.offline.canInstall()   the browser offers to install the page as an app
     PL.offline.install()      its question about that
   ========================================================================== */
(function (root) {
  'use strict';
  const PL = root.PL || (root.PL = {});
  const U = PL.util;
  const { el } = U;

  const OWN = 'pylab-v1', LIB = 'pylab-python';         // (as in pylab-sw.js)
  const ELSEWHERE = /^https:\/\/cdn\.jsdelivr\.net\/(pyodide\/v[^/]+|gh\/nvkelso\/natural-earth-vector@v[^/]+)\//;
  const SITE = new URL('./', location.href), PAGE = new URL('./pylab.html', location.href).href, NEXT = `${PAGE}?next`;
  const DOCS = './pylab/data/pylab-docs/';
  const DAY = 24 * 3600e3, LOOK_EVERY = 30 * 60e3;

  const build = () => document.documentElement.dataset.build || '';
  const buildOf = (html) => (/<html[^>]*\sdata-build="([^"]+)"/.exec(html) || [])[1] || '';
  const can = () => 'serviceWorker' in navigator && typeof caches !== 'undefined' && root.isSecureContext;
  const wanted = () => can() && U.store.get('offline', location.protocol === 'https:');
  const installed = () => ['standalone', 'window-controls-overlay'].some((m) => matchMedia(`(display-mode: ${m})`).matches) || navigator.standalone === true;
  const good = (r) => !!r && r.ok && !r.redirected;
  const at = (path) => { const u = new URL(path, SITE); u.searchParams.set('v', build()); return u.href; };
  const kept = (cache, url) => cache.match(url, { ignoreVary: true });

  let app = null, filling = null, asked = null, failed = '';

  /* ---- the copy ------------------------------------------------------------------------------------ */

  /* All that the page is made of: what it names, what it has fetched, and what its worker has. */
  async function needed(html) {
    const urls = new Set([...html.matchAll(/(?:src|href)="(\.\/[^"]+\.(?:js|css|svg|png|webmanifest)(?:\?[^"]*)?)"/g)].map((m) => new URL(m[1], SITE).href));
    const fetched = [...performance.getEntriesByType('resource').map((e) => e.name), ...await PL.engine.fetched()];
    for (const name of [...fetched, at('./pylab/js/pylab-worker.mjs'), at('./pylab/js/pylab-store.mjs'), at(`${DOCS}index.json`), at(`${DOCS}search.json`),
      ...PL.start.EXAMPLES.map(([n]) => new URL(`./pylab/images/start/${n}.webp`, SITE).href)]) {
      let u;
      try { u = new URL(name); } catch (e) { continue; }
      if (ELSEWHERE.test(u.href) || (u.origin === SITE.origin && u.pathname.startsWith(SITE.pathname) && u.pathname !== new URL(PAGE).pathname && !u.pathname.endsWith('/pylab-sw.js'))) urls.add(u.href);
    }
    return urls;
  }

  /* Those not kept yet are fetched, a few at a time; false when one of them could not be. */
  async function take(urls, told) {
    const own = await caches.open(OWN), lib = await caches.open(LIB), todo = [];
    for (const url of urls) { const cache = ELSEWHERE.test(url) ? lib : own; if (!(await kept(cache, url))) todo.push([cache, url]); }
    let n = 0, all = true;
    const one = async () => {
      while (all && todo.length) {
        // (the service worker, if it has this page by now, is told that the file is written here: Safari keeps one twice that
        // two write at the same time)
        const [cache, url] = todo.shift(), res = await fetch(url, { headers: { Accept: '*/*, x-pylab/keep' } }).catch(() => null);
        // (without a network an earlier version of a file may answer, which says another address)
        if (!good(res) || res.url !== url || !(await res.clone().blob()).size) { all = false; return; }
        await cache.put(url, res);
        n += 1;
        if (told) told(n, n + todo.length);
      }
    };
    await Promise.all([one(), one(), one()]);
    return all;
  }

  async function fill() {
    const own = await caches.open(OWN);
    const mine = async (r) => { r = await r; return good(r) && buildOf(await r.clone().text()) === build() ? r : null; };
    const html = await mine(kept(own, NEXT)) || await mine(kept(own, PAGE)) || await mine(fetch(PAGE, { cache: 'no-cache' }).catch(() => null));
    if (!html) return false;            // (the site has a newer version by now: the next visit keeps that)
    const urls = await needed(await html.clone().text());
    if (!(await take(urls))) return false;
    await own.put(PAGE, html);
    await own.delete(NEXT);
    // what only an earlier version used goes
    const paths = new Set([...urls].map((u) => new URL(u).pathname)), python = [...urls].map((u) => (/^.*\/pyodide\/v[^/]+\//.exec(u) || [])[0]).find(Boolean);
    for (const { url } of await own.keys()) {
      const u = new URL(url), v = u.searchParams.get('v');
      if (url !== PAGE && ((paths.has(u.pathname) && !urls.has(url)) || (/\/pylab\/(py|data)\//.test(u.pathname) && v !== null && v !== build()))) await own.delete(url);
    }
    const lib = await caches.open(LIB);
    if (python) for (const { url } of await lib.keys()) if (/\/pyodide\/v/.test(url) && !url.startsWith(python)) await lib.delete(url);
    return true;
  }

  /* The copy made whole; one at a time. */
  function keepAll() {
    if (!filling) {
      filling = (async () => {
        try {
          await navigator.serviceWorker.register('./pylab-sw.js', { scope: './pylab' });
          const done = await fill();
          failed = done ? '' : 'Some of the files could not be fetched just now: the next visit tries again.';
          return done;
        } catch (e) {
          failed = e && e.name === 'QuotaExceededError' ? 'The browser has no room left for it.' : `The browser does not keep it (${(e && e.message) || e}).`;
          return false;
        } finally { filling = null; }
      })();
    }
    return filling;
  }

  /* The pages of all functions, which come one subject at a time otherwise. */
  async function helpUrls() {
    const own = await caches.open(OWN), url = at(`${DOCS}index.json`), res = await kept(own, url) || await fetch(url);
    return [...new Set(Object.values((await res.json()).names))].map((slug) => at(`${DOCS}${slug}.json`));
  }
  async function keepHelp(told) {
    U.store.set('offlineHelp', true);
    return take(await helpUrls(), told).catch(() => false);
  }

  async function state() {
    const own = await caches.open(OWN), page = await kept(own, PAGE), out = { page: false, help: false };
    if (page) out.page = buildOf(await page.text()) === build() || 'earlier';
    if (out.page) {
      try { const have = new Set((await own.keys()).map((r) => r.url)); out.help = (await helpUrls()).every((u) => have.has(u)); } catch (e) { /* no network, and Help's index not kept */ }
    }
    return out;
  }

  /* What the site has under the same addresses now, once a day. */
  async function compare() {
    const last = U.store.get('offlineChecked', null);
    if (last && last.build === build() && Math.abs(Date.now() - last.t) < DAY) return;
    const own = await caches.open(OWN), urls = (await own.keys()).map((r) => r.url).filter((u) => /[?&]v=/.test(u) && !u.includes('/pylab-docs/'));
    let changed = 0;
    for (let i = 0; i < urls.length; i += 6) {
      const some = await Promise.all(urls.slice(i, i + 6).map(async (url) => {
        const res = await fetch(url, { cache: 'no-cache', headers: { 'X-PyLAB-Check': '1' } });
        if (!good(res)) throw new Error(`HTTP ${res.status}`);
        const now = await res.clone().arrayBuffer(), had = await kept(own, url), was = had && await had.arrayBuffer();
        if (!now.byteLength || (was && same(was, now))) return 0;
        await own.put(url, res);
        return 1;
      }));
      changed += some.reduce((a, b) => a + b, 0);
    }
    U.store.set('offlineChecked', { build: build(), t: Date.now() });
    if (changed) app.newVersion();
  }
  function same(a, b) {
    if (a.byteLength !== b.byteLength) return false;
    const p = new Uint8Array(a), q = new Uint8Array(b);
    for (let i = 0; i < p.length; i++) if (p[i] !== q[i]) return false;
    return true;
  }

  /* ---- a newer version ----------------------------------------------------------------------------- */
  let looked = Date.now();
  async function look() {
    if (document.visibilityState !== 'visible' || Date.now() - looked < LOOK_EVERY || navigator.onLine === false) return;
    looked = Date.now();
    const res = await fetch(PAGE, { cache: 'no-cache' }).catch(() => null);
    const there = good(res) ? buildOf(await res.text()) : '';
    if (there && there !== build()) app.newVersion();
  }

  /* ---- as an app ----------------------------------------------------------------------------------- */
  root.addEventListener('beforeinstallprompt', (ev) => { ev.preventDefault(); asked = ev; });
  root.addEventListener('appinstalled', () => {
    asked = null;
    U.toast('PyLAB is installed: it has a window and an icon of its own, and your files are the same there.', 6000);
    if (wanted()) keepAll().then((done) => done && keepHelp());
  });
  const canInstall = () => !!asked && !installed();
  async function install() {
    if (!canInstall()) return false;
    const ev = asked;
    asked = null;
    ev.prompt();
    const { outcome } = await ev.userChoice;
    return outcome === 'accepted';
  }
  /* How it is done where the browser has no question about it. */
  function byHand() {
    if (installed() || !/Apple/.test(navigator.vendor || '')) return '';
    return navigator.maxTouchPoints > 1 ? 'Share › Add to Home Screen makes it an app on this device.' : 'File › Add to Dock makes it an app on this computer.';
  }

  /* ---- Files and Storage --------------------------------------------------------------------------- */
  async function part(make, btn) {
    const title = 'Without a network';
    if (!can()) return make(title, el('p', null, 'This browser does not keep the page here: it has to be fetched at each visit.'));
    if (!wanted()) return null;
    const box = make(title), say = el('p', { role: 'status' }), acts = el('div', { class: 'pl-acts' });
    box.append(say, acts);
    const draw = async () => {
      const s = await state().catch(() => ({ page: false, help: false })), hand = byHand();
      say.textContent = [s.page === true ? 'PyLAB opens and runs without a network too: the page, Python, NumPy and SciPy are kept in this browser. Other packages are kept once a program has used them.'
        : s.page ? 'The version before this one is kept in this browser, and opens without a network. This one takes its place when all of it is here.'
          : filling ? 'The page and Python are being kept in this browser, so that PyLAB opens without a network too.' : 'PyLAB is not kept for use without a network yet.',
      s.page === true ? '' : failed, s.page && s.help ? 'All of Help is kept too.' : ''].filter(Boolean).join(' ');
      acts.replaceChildren(...[
        s.page === true ? null : btn('Keep It Now', 'The page, Python, NumPy and SciPy, some 40 MB', async (ev) => { ev.target.disabled = true; say.textContent = 'The page and Python are being fetched…'; await keepAll(); draw(); }),
        s.page && !s.help ? btn('Keep All of Help Too', 'The pages of all functions, with their examples and figures: 16 MB', async (ev) => {
          ev.target.disabled = true;
          if (!(await keepHelp((n, all) => { say.textContent = `${n} of ${all} parts of Help are here…`; }))) U.toast('Some of Help could not be fetched: is there a network?', 5000);
          draw();
        }) : null,
        canInstall() ? btn('Install as an App…', 'A window and an icon of its own; your files are the same there', async () => { await install(); draw(); }) : null].filter(Boolean));
      acts.hidden = !acts.children.length;
      if (hand) box.append(...(box.querySelector('.pl-byhand') ? [] : [el('p', { class: 'pl-byhand' }, `${hand} An app made so keeps files of its own: take yours along with a backup.`)]));
      if (filling && s.page !== true) filling.then(draw);
    };
    await draw();
    return box;
  }

  /* ---- the start ----------------------------------------------------------------------------------- */
  function start(desk) {
    if (app) return;
    app = desk;
    document.addEventListener('visibilitychange', look);
    setInterval(look, LOOK_EVERY);
    if (!wanted()) return;
    // (after the start's own work: what Python compiled is kept in those seconds)
    setTimeout(async () => {
      if (!(await keepAll())) return;
      if (U.store.get('offlineHelp', false) || installed()) await keepHelp();
      compare().catch(() => { /* no network, or the site in trouble: another time */ });
    }, U.store.get('offlineWait', 9000));
  }

  PL.offline = { start, part, state, canInstall, install, installed, wanted, keepAll, keepHelp, look: () => { looked = -Infinity; return look(); }, compare };
})(window);
