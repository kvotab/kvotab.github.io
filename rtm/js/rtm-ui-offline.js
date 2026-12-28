/* ==========================================================================
   RTM.HTML, THE PAGE: WITHOUT A NETWORK, AND AS AN APP

   The page's part of the copy of itself that rtm-sw.js answers from when
   there is no network. A moment after the start this file sees to it that
   what every visit needs is kept: the page, its scripts and styles, the
   letters, its solver's worker, what draws the charts. What is fetched late
   -- PHREEQC, what reads a workbook, the modules of the Uncertainty tab, the
   Simple Functions, the examples' pictures -- is kept a moment after it has
   been used, and the rest of it once something has been run, a file at a time
   while the page has nothing else to do. Which files there are, rtm-parts.js
   reads off the sources: each once, in the browser's idle moments, for what
   it names is kept with the copy (LIST) and is there at the next visit.

   A version of the page is kept whole or not at all. A site that has got a
   newer one gives that one's files at the addresses of this one, whatever
   ?v= they end in, and a page that is open since before must not take them
   for its own. So what has come is held until the site has been asked once
   more and still has this version, and is put in the copy then; where the
   site has another, none of it is. A version takes the place of the one
   before it when what that one had is here in this version too, and not
   before (rtm-sw.js says why). A newer one that the site gets while the page
   is open is said in a line over the charts, once nothing is running, and is
   there at the next visit.

   The files behind an address with a version in it are taken from the copy
   without asking the site. An hour after some have come, and then once a day,
   they are compared with what the site has under the same addresses: a site
   in the middle of a change may give a file as it was, and one changed there
   without a new address is not to be kept for ever.

   It is done over https only: a server on one's own computer has no use for
   a copy (localStorage 'kvot-rtm-offline' = 'on' turns it on there, for the
   tests), and a page opened from the disk can have none. Whoever wants none
   says so in the window that tells what is kept, and it goes.

   A browser that can install the page as an app (rtm/rtm.webmanifest) says so
   to it, and that window has a button for it. The app opens in the full
   window, and with a file of a model or an input for PHREEQC that the
   computer hands it at a double click.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // rtm-ui-core.js
    $, afterPress, redraw, state, touched, saveState, setStatus, notice, busyFor,
    // rtm-ui-pq.js
    pq,
    // rtm-ui-panel.js
    openWindow,
    // rtm-ui-text.js
    takeFiles,
    // rtm-ui-gallery.js
    examplePictures,
  } = ui;

  /** Where the copy is, and the page in it: as it is given without a network, and the next version while its files come (as in rtm-sw.js). */
  const { COPY } = RtmStore;
  const PAGE = new URL('./rtm.html', location.href).href;
  const NEXT = `${PAGE}?next`;
  /** And beside it what each of the files kept names, as RtmParts.known writes it. */
  const LIST = `${PAGE}?list`;
  /** What is asked of the network itself, and not answered from the copy: rtm-sw.js lets it by. */
  const FOR_COPY = { headers: { 'X-RTM-Copy': '1' } };
  /** localStorage: 'on' or 'off' where it has been said, and when the files were last compared with the site's. */
  const CHOICE = 'kvot-rtm-offline';
  const COMPARED = 'kvot-rtm-compared';

  // How long after the page's own start the copy is seen to, and after a part of it was used; how often the site is asked for a
  // newer version; how often it is compared with, and how soon after files have come; how long one file may take; and of
  // what is fetched late, how many files are held until the site has been asked once more.
  const START_WAIT = 3000;
  const LOOK_EVERY = 30 * 60e3;
  const COMPARE_EVERY = 24 * 3600e3;
  const COMPARE_SOON = 3600e3;
  const FILE_WAIT = 120e3;
  const TOGETHER = 20;

  const kept = (key) => { try { return localStorage.getItem(key); } catch (e) { return null; } };
  const keep = (key, value) => { try { localStorage.setItem(key, value); } catch (e) { /* this visit only */ } };

  /** Whether this browser can keep a copy of the page here at all. */
  const can = () => /^https?:$/.test(location.protocol) && window.isSecureContext && 'serviceWorker' in navigator && typeof caches !== 'undefined';
  const wanted = () => can() && (kept(CHOICE) === 'on' || (kept(CHOICE) !== 'off' && location.protocol === 'https:'));
  /** Whether the page is an app's window of its own, and no tab of a browser. */
  const isApp = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

  /* ---------------------------------------------------------------------
     This version of the page
     --------------------------------------------------------------------- */
  let mine = null;            // { build, files }: what the page says it is, and the files in its tags, read off it as it starts
  function readMine() {
    const tags = 'script[src], img[src], link:is([rel~="stylesheet"], [rel~="icon"], [rel="apple-touch-icon"], [rel="preload"], [rel="manifest"])[href]';
    const files = [...document.querySelectorAll(tags)].map((el) => new URL(el.getAttribute('src') || el.getAttribute('href'), PAGE).href);
    return { build: document.documentElement.dataset.build || '', files: new Set(files.filter((url) => new URL(url).origin === location.origin)) };
  }
  /** Whether a page's text is this version of it. */
  function isMine(html) {
    const v = RtmParts.versionOf(html, PAGE);
    return v.files.length > 0 && v.build === mine.build && v.files.every((url) => mine.files.has(url));
  }
  /** The last of a version's marks: its build and its files' stamps are dates, and the newer of two versions has the later one. */
  const newest = ({ build, files }) => [build, ...[...files].map((url) => new URL(url).searchParams.get('v') || '')].sort().pop();

  /** Every file of this version gone through, `read` as RtmParts.walk has it: the examples' pictures, which are the least missed, last. */
  async function throughAll(read) {
    const files = await RtmParts.walk([...mine.files].map((url) => ({ url, late: false })), read, PAGE);
    for (const url of examplePictures().map((at) => new URL(at, PAGE).href)) if (!files.has(url)) { files.set(url, true); await read(url, true); }
    return files;
  }

  /* ---------------------------------------------------------------------
     The copy
     --------------------------------------------------------------------- */
  let filling = null;         // the copy being filled, a promise
  let all = false;            // whether all that is fetched late is to be kept, or what has been used
  let hurry = false;          // somebody waits for it
  let at = '';                // what is being fetched for it now, by its kind
  let why = '';               // why it could not be made whole, when it could not
  const reason = (e) => (navigator.onLine === false ? 'there is no connection' : e.name === 'QuotaExceededError' ? 'this browser has no more room for it'
    : e.name === 'AbortError' || e.name === 'TypeError' ? 'the connection did not hold' : e.message);

  /** When the browser has nothing else to do, or after `most` ms; at once where somebody waits. */
  const idle = (most) => new Promise((resolve) => {
    if (hurry) resolve();
    else if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(() => resolve(), { timeout: most });
    else setTimeout(resolve, 50);
  });
  /** When the page has nothing else to do either: no run, and nothing at PHREEQC. */
  const quiet = () => new Promise((resolve) => {
    const look = () => {
      if (!hurry && wanted() && (busyFor() || state.running || pq.busy)) setTimeout(look, 1000);
      else idle(5000).then(resolve);
    };
    look();
  });

  const asking = new Set();   // what ends each of the fetches that are on their way
  /** What the site itself has at an address, once all of it has come; null where that is an error of the site's, or empty. */
  async function fromSite(url, how) {
    const end = new AbortController();
    const timer = setTimeout(() => end.abort(), FILE_WAIT);
    asking.add(end);
    try {
      const res = await fetch(url, { ...FOR_COPY, ...how, signal: end.signal });
      return res.ok && !res.redirected && (await res.clone().blob()).size ? res : null;
    } finally {
      clearTimeout(timer);
      asking.delete(end);
    }
  }
  const NEWER = 'the site has a newer version of it, which is kept when the page is opened the next time';
  /** Which version of the page the site has now: 'this' one, or 'another', which is said where it is the newer; null where the site does not answer. */
  async function siteHas() {
    const res = await fromSite(PAGE, { cache: 'no-cache' }).catch(() => null);
    if (!res) return null;
    const html = await res.text();
    if (isMine(html)) return 'this';
    if (newest(RtmParts.versionOf(html, PAGE)) >= newest(mine)) sayNewer();
    return 'another';
  }

  /** The page itself, to be put in its place: this version of it, or null where that is there. The site may have a newer one by now, and then the next visit keeps that. */
  async function pageToKeep(cache) {
    const next = await cache.match(NEXT);
    if (next && isMine(await next.clone().text())) return next;
    const page = await cache.match(PAGE);
    if (page && isMine(await page.text())) return null;
    const res = await fromSite(PAGE, { cache: 'no-cache' });
    if (!res) throw new Error('the site did not give the page');
    if (!isMine(await res.clone().text())) throw new Error(NEWER);
    return res;
  }

  let list = null;            // what the files name, as far as they have been read (RtmParts.known)
  let listed = '';            // and as it is in the copy
  async function theList(cache) {
    if (list) return;
    const res = await cache.match(LIST);
    listed = res ? await res.text() : '';
    list = RtmParts.known(listed);
  }
  async function keepList(cache, files) {
    const text = list.text(files);
    if (text === listed) return;
    await cache.put(LIST, new Response(text));
    listed = text;
  }
  /** What a file of the copy names, null where that is nothing: from the list, or read off it, for which `first` is waited for. `open` gives the file. */
  async function namesOf(url, late, open, first) {
    if (!RtmParts.names(url)) return null;
    // An address that tells no version may have another file behind it than the one that was read: the site's own mark of it tells.
    let file = RtmParts.lasting(url) ? null : await open();
    const mark = file ? file.headers.get('ETag') || file.headers.get('Last-Modified') || '' : 'v';
    const had = list.of(url, mark, late);
    if (had) return had;
    file = file || await open();
    if (!file) return null;
    await first();
    const names = RtmParts.named(url, await file.text(), PAGE);
    list.add(url, mark, names);
    return names.map((one) => ({ ...one, late: late || one.late }));
  }

  /* What this visit has fetched, by address; what is fetched late and is not in the copy, as far as the last look knows; and
     what of that has been seen to because it was used, once each: one that does not come then is asked for after the next run,
     or when there is a network again. */
  const used = new Set();
  let left = new Set();
  const seen = new Set();
  let soon = 0;
  /** A part that the copy is without is put there a moment after it has been used. */
  function seeUsed() {
    if (!started || ![...left].some((url) => used.has(url) && !seen.has(url))) return;
    clearTimeout(soon);
    soon = setTimeout(async () => {
      await filling;
      const now = [...left].filter((url) => used.has(url) && !seen.has(url));
      for (const url of now) seen.add(url);
      if (now.length && wanted()) seeTo(false);
    }, START_WAIT);
  }

  /**
    The copy brought up to this version: what every visit needs; and of what is fetched late what the version before had
    and what this visit has used, or with `rest` all of it. Answers whether this version is what opens without a network.
  */
  async function fill(rest) {
    const cache = await caches.open(COPY);
    const page = await pageToKeep(cache);
    await theList(cache);
    const here = new Set((await cache.keys()).map(({ url }) => url));
    const had = new Set([...here].map((url) => new URL(url).pathname));
    for (const { name } of performance.getEntriesByType('resource')) used.add(name);
    let whole = true;
    let more = rest;
    const come = new Map();   // what has come and is not in the copy yet: address → { res, needed }
    /** That put in the copy, if the site has this version still. */
    const putIn = async () => {
      if (!come.size) return;
      const has = await siteHas();
      if (has === 'another') throw new Error(NEWER);
      if (!has) {
        if ([...come.values()].some(({ needed }) => needed)) throw new Error('the connection did not hold');
        // Parts nobody has used yet: the version is kept without them, and without the rest.
        whole = false;
        more = false;
        why = 'the connection did not hold';
      } else {
        for (const [url, { res }] of come) await cache.put(url, res);
        keep(COMPARED, String(Date.now() - COMPARE_EVERY + COMPARE_SOON));
      }
      come.clear();
    };
    const without = new Set();
    const files = await throughAll(async (url, late) => {
      let res = null;
      if (!here.has(url)) {
        const needed = !late || used.has(url) || had.has(new URL(url).pathname);
        if (!needed && !more) { whole = false; without.add(url); return null; }
        if (late) await quiet();
        if (!wanted()) throw new Error('it is not wanted any more');
        at = RtmParts.kindOf(url, late);
        try {
          res = await fromSite(url);
          if (!res) throw new Error(`${new URL(url).pathname.split('/').pop()} did not come whole`);
        } catch (e) {
          if (needed) throw e;
          // A part nobody has used yet: the version is kept without it, and without the rest where the connection has gone.
          whole = false;
          without.add(url);
          why = reason(e);
          if (e.name === 'TypeError' || e.name === 'AbortError') more = false;
          return null;
        }
        come.set(url, { res: res.clone(), needed });
        if (late && come.size >= TOGETHER) await putIn();
      }
      const names = await namesOf(url, late, async () => res || cache.match(url, { ignoreVary: true }), () => idle(500));
      // What a part brings in with it has been used with it.
      if (names && used.has(url)) for (const one of names) if (one.along) used.add(one.url);
      return names;
    });
    await putIn();
    await keepList(cache, files);
    if (page) await cache.put(PAGE, page);
    left = without;
    const next = await cache.match(NEXT);
    if (next && !isMine(await next.text())) return true;
    await cache.delete(NEXT);
    // What only an earlier version used goes; where not all of this one is known yet, only other versions of the same files.
    const stay = [LIST, ...files.keys()];
    const only = whole ? null : stay.map((url) => new URL(url).pathname);
    navigator.serviceWorker.ready.then(({ active }) => active.postMessage({ type: 'tidy', stay, only }));
    return true;
  }

  /** The copy seen to, one filling at a time: with `rest` all that is fetched late too. Answers whether it is there. */
  function seeTo(rest) {
    all = all || !!rest;
    filling = filling || (async () => {
      let done = false;
      try {
        await navigator.serviceWorker.register('./rtm-sw.js', { scope: './rtm' });
        // What is needed first, and that in its place before the rest is begun.
        for (let asked = null; asked !== all;) {
          asked = asked === null ? false : all;
          why = '';
          done = await fill(asked);
        }
      } catch (e) {
        why = reason(e);
      } finally {
        filling = null;
        hurry = false;
        at = '';
        if (looking()) draw();
      }
      return done;
    })();
    return filling;
  }

  /** Whether the connection is one to spare: the reader has asked for few bytes, or it is very slow. */
  const thrifty = () => { const c = navigator.connection; return !!c && (!!c.saveData || /2g/.test(c.effectiveType || '')); };

  let started = false;        // the copy has been seen to for the first time
  let ran = false;            // something has been run
  /** After a run, the page's own or PHREEQC's: what is fetched late is kept too, when there is time for it. */
  function copyRest() {
    if (ran || !wanted() || thrifty()) return;
    ran = true;
    if (started) seeTo(true);
  }

  /** The copy and what keeps it, gone. */
  async function forget() {
    all = false;
    if (filling) {
      for (const end of asking) end.abort();
      await filling;
    }
    list = null;
    left = new Set();
    for (const one of await navigator.serviceWorker.getRegistrations()) if (one.scope === new URL('./rtm', location.href).href) await one.unregister();
    await RtmStore.dropCopy(caches);
  }

  /* ---------------------------------------------------------------------
     A newer version
     --------------------------------------------------------------------- */
  let told = false;
  /** Said once, when nothing is running; and taken when the page is opened the next time, or at the reader's word. */
  function sayNewer() {
    if (told) return;
    if (busyFor() || state.running || pq.busy) { setTimeout(sayNewer, 5000); return; }
    told = true;
    notice('newer', 'There is a newer version of this page, which is loaded the next time the page is opened. Your model and settings stay; a run is made again.',
      { shut: true, buttons: [{ word: 'Load it now', action: 'rtm:newerNow' }] });
  }
  let looked = Date.now();
  function lookNow() {
    if (told || document.hidden || navigator.onLine === false || Date.now() - looked < LOOK_EVERY) return;
    if (!wanted()) return;
    looked = Date.now();
    siteHas();
  }

  /** What tells one file from another: a sum over all of it, which the browser works out beside the page. */
  const sumOf = async (res) => new Uint8Array(await crypto.subtle.digest('SHA-256', await res.arrayBuffer())).join();
  /** What the site has under the addresses of the files kept, when it is time for it. One that has changed is kept as it is now, for the next visit. */
  async function compare() {
    if (Math.abs(Date.now() - Number(kept(COMPARED))) < COMPARE_EVERY) return;
    keep(COMPARED, String(Date.now()));
    // While the site has another version, what lies at these addresses is that one's.
    if (await siteHas() !== 'this' || !wanted()) return;
    const cache = await caches.open(COPY);
    const urls = (await cache.keys()).map(({ url }) => url).filter((url) => new URL(url).searchParams.has('v'));
    const changed = [];
    for (let i = 0; i < urls.length; i += 6) {
      await quiet();
      await Promise.all(urls.slice(i, i + 6).map(async (url) => {
        const now = await fromSite(url, { cache: 'no-cache' });
        const had = await cache.match(url, { ignoreVary: true });
        if (now && had && await sumOf(now.clone()) !== await sumOf(had)) changed.push([url, now]);
      }));
    }
    if (!changed.length || await siteHas() !== 'this' || !wanted()) return;
    // (what they name is read again: another file at the same address is what the list does not reckon with)
    for (const [url, res] of changed) {
      await cache.put(url, res);
      if (list) list.drop(url);
    }
    await cache.delete(LIST);
    listed = '';
    sayNewer();
  }

  /* ---------------------------------------------------------------------
     The window that tells what is kept
     --------------------------------------------------------------------- */
  const looking = () => $('rtmOffline').open;

  const sizes = new Map();    // how big each file of the copy is, as it was read since a window was opened
  const takeSizes = (cache, urls) => Promise.all([...urls].filter((url) => !sizes.has(url)).map(async (url) => {
    const res = await cache.match(url, { ignoreVary: true });
    if (res) sizes.set(url, (await res.blob()).size);
  }));
  /** How much of the page this browser keeps, in bytes. */
  async function copySize() {
    if (typeof caches === 'undefined' || !await caches.has(COPY)) return 0;
    const cache = await caches.open(COPY);
    const here = (await cache.keys()).map(({ url }) => url);
    sizes.clear();
    await takeSizes(cache, here);
    return here.reduce((sum, url) => sum + (sizes.get(url) || 0), 0);
  }
  /** Which version opens without a network: 'this' one, the one 'before' it, one that came 'after' it and is open in another tab, or none (''). */
  function opensAs(html) {
    if (isMine(html)) return 'this';
    return newest(RtmParts.versionOf(html, PAGE)) > newest(mine) ? 'after' : 'before';
  }
  /** What there is of the copy: which version opens without a network, and of each kind how much is here, [{ kind, here, of, bytes }]. */
  async function inventory() {
    const cache = await caches.open(COPY);
    const page = await cache.match(PAGE);
    const here = new Set((await cache.keys()).map(({ url }) => url));
    await theList(cache);
    await takeSizes(cache, here);
    // (Without what gives it, a copy opens nothing.)
    const gives = await navigator.serviceWorker.getRegistration(PAGE);
    const opens = page && gives && gives.active ? opensAs(await page.text()) : '';
    const kinds = new Map();
    await throughAll(async (url, late) => {
      const kind = RtmParts.kindOf(url, late);
      const k = kinds.get(kind) || { kind, here: 0, of: 0, bytes: 0 };
      kinds.set(kind, k);
      k.of += 1;
      if (!here.has(url) || !sizes.has(url)) return null;
      k.here += 1;
      k.bytes += sizes.get(url);
      return namesOf(url, late, () => cache.match(url, { ignoreVary: true }), async () => { /* the reader waits for it */ });
    });
    return { opens, kinds: [...kinds.values()].sort((a, b) => RtmParts.KINDS.indexOf(a.kind) - RtmParts.KINDS.indexOf(b.kind)) };
  }

  /** How a browser that has no button for it makes the page an app. */
  function byHand() {
    if (isApp() || offer || !/Apple/.test(navigator.vendor || '')) return '';
    return `${navigator.maxTouchPoints > 1 ? 'Share, then Add to Home Screen,' : 'File, then Add to Dock…,'} in Safari makes an app of the page, with a window and an icon of its own.`;
  }

  let drawing = 0;
  async function draw() {
    const mark = ++drawing;
    const on = wanted();
    $('rtmOfflineTick').hidden = !can();
    $('rtmOfflineKeep').checked = on;
    $('rtmOfflineInstall').hidden = !offer || isApp();
    $('rtmOfflineApp').textContent = byHand();
    let said;
    let rows = [];
    let more = false;
    if (!can()) {
      said = location.protocol === 'file:' ? 'The page was opened from the disk of this computer, and needs no network.'
        : 'This browser keeps no copy of the page here, which has to be fetched at each visit.';
    } else if (!on) said = why ? `What was kept of the page could not be taken away: ${why}.` : 'Nothing of the page is kept here: it is fetched at each visit.';
    else {
      const { opens, kinds } = await inventory().catch((e) => { why = e.message; return { opens: '', kinds: [] }; });
      if (mark !== drawing) return;
      if (opens === 'after') kinds.length = 0;
      const missing = kinds.filter((k) => k.here < k.of);
      const bytes = kinds.reduce((sum, k) => sum + k.bytes, 0);
      const now = filling && at ? ` The rest is being fetched: ${at.replace(/^The /, 'the ')}.` : why ? ` The rest could not be fetched just now: ${why}.` : '';
      const later = 'What is not here yet comes as it is first used, or after a run, when the page has nothing else to do.';
      more = missing.length > 0 && !hurry;
      if (opens === 'this' && !missing.length) said = `The page opens and works without a network: all of it is here, ${RtmFiles.sizeSaid(bytes)}.`;
      else if (opens === 'this') said = `The page opens without a network.${now}${hurry ? '' : ` ${later}`}`;
      else if (opens === 'before') said = `The version before this one is here, and opens without a network. This one takes its place when it is here too.${now}`;
      else if (opens === 'after') said = 'A newer version of the page is here, and opens without a network: the next visit has it.';
      else said = why ? `The page is not here yet. It could not be kept: ${why}.` : 'The page is being kept…';
      rows = kinds.map((k) => [k.kind, k.here === k.of ? RtmFiles.sizeSaid(k.bytes) : k.here && filling ? 'on its way' : 'not here yet']);
    }
    afterPress(() => {
      if (mark !== drawing) return;
      $('rtmOfflineSaid').textContent = said;
      $('rtmOfflineRest').hidden = !more;
      redraw($('rtmOfflineParts'), rows.map(([kind, has]) => {
        const row = document.createElement('tr');
        const th = document.createElement('th');
        th.scope = 'row';
        th.textContent = kind;
        const td = document.createElement('td');
        td.textContent = has;
        row.append(th, td);
        return row;
      }));
      $('rtmOfflineParts').hidden = !rows.length;
    });
  }

  /** The rest asked for by hand, now. */
  async function fetchRest() {
    hurry = true;
    let done = false;
    const going = seeTo(true).then(() => { done = true; });
    // What is being fetched, told as it changes, one look at the copy after the other.
    while (!done) {
      if (looking()) await draw();
      await new Promise((resolve) => setTimeout(resolve, 1500));
    }
    await going;
  }

  let settled = Promise.resolve();   // what the tick asked for last has been begun, or done where it takes the copy away
  /** The tick: one change of mind after the other. */
  function chooseKeep(on) {
    keep(CHOICE, on ? 'on' : 'off');
    why = '';
    draw();
    settled = settled.then(async () => {
      if (wanted() !== on) return;
      if (on) {
        started = true;
        watch();
        seeTo(ran);
      } else await forget().catch((e) => { why = e.message; });
      draw();
    });
  }

  /* ---------------------------------------------------------------------
     As an app
     --------------------------------------------------------------------- */
  let offer = null;           // the browser's offer to install the page, which it makes by an event, until it is taken up
  window.addEventListener('beforeinstallprompt', (ev) => {
    ev.preventDefault();
    offer = ev;
    if (looking()) draw();
  });
  window.addEventListener('appinstalled', () => {
    offer = null;
    if (looking()) draw();
    // An app is there for good: it has all of the page.
    if (wanted()) { hurry = true; seeTo(true); }
  });
  async function install() {
    const now = offer;
    if (!now) return;
    // (It can be asked once; a browser that is told no may offer it again.)
    offer = null;
    await now.prompt();
    draw();
  }

  /** The files that the computer opened the app with. */
  async function openLaunched(handles) {
    try { await takeFiles(await Promise.all(handles.map((h) => h.getFile()))); } catch (e) { setStatus(`${handles[0].name} could not be opened: ${e.message}`, 'error'); }
  }

  /* ---------------------------------------------------------------------
     The start
     --------------------------------------------------------------------- */
  let watching = false;
  /** What the page looks out for as long as a copy is kept: a newer version at the site, and the network, where something is missing. */
  function watch() {
    if (watching) return;
    watching = true;
    setInterval(lookNow, LOOK_EVERY);
    document.addEventListener('visibilitychange', lookNow);
    window.addEventListener('online', () => { if (started && why && wanted()) seeTo(false); });
  }

  function initOffline() {
    mine = readMine();
    try {
      new PerformanceObserver((got) => {
        for (const { name } of got.getEntries()) used.add(name);
        seeUsed();
      }).observe({ type: 'resource', buffered: true });
    } catch (e) { /* what the browser has listed itself is looked through at each filling */ }
    if ('launchQueue' in window) window.launchQueue.setConsumer(({ files }) => { if (files && files.length) openLaunched([...files]); });
    if (!wanted()) return;
    watch();
    touched.then(() => setTimeout(async () => {
      if (!wanted()) return;
      started = true;
      // An app has all of the page; and so has whoever runs something in it, at this visit or the last.
      if (!await seeTo(!thrifty() && (ran || !!state.result || isApp()))) return;
      compare().catch(() => { /* no network, or the site in trouble: another time */ });
    }, START_WAIT));
  }

  registerActions({
    'rtm:offline': () => {
      $('rtmKeeps').close();
      sizes.clear();
      $('rtmOfflineSaid').textContent = 'Looking at what is here…';
      $('rtmOfflineParts').hidden = true;
      openWindow('rtmOffline');
      draw();
    },
    'rtm:offlineKeep': (ev, box) => { chooseKeep(box.checked); },
    'rtm:offlineRest': () => { fetchRest(); },
    'rtm:offlineInstall': () => { install(); },
    'rtm:newerNow': () => { saveState(); location.reload(); },
  });

  // What the files after this one use of it, and those before it by ui.name.
  Object.assign(ui, {
    initOffline, copyRest, copySize, isApp,
  });
}(RtmUI));
