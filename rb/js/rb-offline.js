/* ==========================================================================
   WITHOUT A NETWORK, AND AS AN APP

   The page's part of the copy that rb-sw.js answers from when there is no
   network. Once the page has started, this script sees to it that all that
   this version of it is made of is kept: the page and its files, its two
   workers, the letters its text is written in, and the libraries. Only then
   does the version take the place of the one before it, whose files go. A
   compression plugin (rb-lazy.js) is kept once it has been used, and in an
   app all of them are. The files that are opened never are. It is done over
   https only: a server on one's own computer has no use for a copy
   (localStorage 'kvot-rb-offline' = 'on' turns it on there, for the tests).

   The files behind an address with a version in it are taken from the copy
   without asking the site. Once a day they are compared with what the site
   has under the same addresses, so that a file changed there without a new
   address is not kept for ever.

   A browser that can install the page as an app (rb/rb.webmanifest) says so
   to it, and the start screen has a button for that. The app has a window of
   its own, without the site's header and footer, and the computer opens a
   data file in it at a double-click: the browser hands the page the file,
   which is opened as a chosen one is.

   In VS Code there is nothing of this: the extension is its own copy.
   ========================================================================== */

'use strict';   // see the script manifest in rb.html for why

/** Where the copy is: the site's files, and the libraries from other servers (as in rb-sw.js). */
const COPY_OWN = 'rb-v1', COPY_LIBRARIES = 'rb-libraries';

/** The page, at the one address its copy is kept under, and at the one where a newer one waits until its files are there. */
const COPY_PAGE = new URL('./rb.html', location.href).href, COPY_NEXT = `${COPY_PAGE}?next`;

/** How long after the page's own start the copy is seen to, and how often it is compared with what the site has, in ms. */
const COPY_WAIT = 3000, COPY_COMPARED_EVERY = 24 * 3600e3;

/** When it last was (localStorage). */
const COPY_COMPARED_KEY = 'kvot-rb-compared';

/** Whether the page is an app's window of its own, and no tab of a browser (rb.html's head finds out, before the first paint). */
function isApp() {
  return document.documentElement.classList.contains('rb-app');
}

/* ── the copy ───────────────────────────────────────────────────────────── */

/** Whether the page keeps a copy of itself in this browser. */
function keepsCopy() {
  if (rbInVsCode() || !window.isSecureContext || !('serviceWorker' in navigator) || typeof caches === 'undefined') return false;
  let pref = null;
  try { pref = localStorage.getItem('kvot-rb-offline'); } catch (e) { ignoreFailure('keepsCopy', e); }
  return pref === null ? location.protocol === 'https:' : pref === 'on';
}

/** The site's own files that a page has in its tags. @returns {Set<string>} Their addresses */
function filesNamedIn(doc) {
  const named = new Set();
  for (const el of doc.querySelectorAll('script[src], img[src], link[rel~="stylesheet"][href], link[rel~="icon"][href]')) {
    const { href, origin } = new URL(el.getAttribute('src') || el.getAttribute('href'), COPY_PAGE);
    if (origin === location.origin) named.add(href);
  }
  return named;
}

/**
 * The page to be kept: the version of it that is running. The one that came
 * last may be a newer one, which the site has got since; then there is none to
 * keep now, and the next visit sees to that.
 *
 * @param {Cache} own
 * @returns {Promise<{answer: Response, named: Set<string>}|null>} The page, and the files it names
 */
async function pageToKeep(own) {
  const running = filesNamedIn(document);
  for (const get of [() => own.match(COPY_NEXT), () => own.match(COPY_PAGE), () => fetch(COPY_PAGE, { cache: 'no-cache' })]) {
    const answer = await get().catch(() => null);
    if (!answer || !answer.ok || answer.redirected) continue;
    const named = filesNamedIn(new DOMParser().parseFromString(await answer.clone().text(), 'text/html'));
    if (named.size && [...named].every(url => running.has(url))) return { answer, named };
  }
  return null;
}

/** The typefaces' files with the letters that the page's own text is written in, those of them too that it has not come to yet. */
function letterFiles() {
  const files = [];
  for (const { href, cssRules } of [...document.styleSheets].filter(sheet => sheet.href && new URL(sheet.href).origin === location.origin)) {
    for (const rule of cssRules) {
      const named = rule instanceof CSSFontFaceRule && /url\("?([^")]*Latin1[^")]*)"?\)/.exec(rule.style.getPropertyValue('src'));
      if (named) files.push(new URL(named[1], href).href);
    }
  }
  return files;
}

/** What the page has fetched of the site's files that no tag of it names: pictures, and typefaces. */
function filesFetched() {
  return performance.getEntriesByType('resource').map(({ name }) => name)
    .filter(name => name.startsWith(`${location.origin}/`) && /\.(?:js|css|svg|png|woff2?)$/.test(new URL(name).pathname) && !/\/rb-sw\.js$/.test(name));
}

/**
 * A file fetched for the copy.
 *
 * @param {Cache} cache
 * @param {string} url
 * @param {RequestInit} [how]
 * @returns {Promise<boolean>} Whether it is there now
 */
async function keepFile(cache, url, how) {
  const answer = await fetch(url, how).catch(() => null);
  // (without a network an earlier version of it may answer, which says another address; and an empty file is a mistake of the server's)
  if (!answer || !answer.ok || answer.redirected || answer.url !== url || !(await answer.clone().blob()).size) return false;
  await cache.put(url, answer);
  return true;
}

/** Those of the files that are not kept yet are fetched, a few at a time. @returns {Promise<boolean>} Whether all of them are there */
async function keepFiles(cache, urls) {
  const missing = [];
  for (const url of urls) if (!await cache.match(url, { ignoreVary: true })) missing.push(url);
  let all = true;
  const some = async () => {
    while (all && missing.length) if (!await keepFile(cache, missing.shift())) all = false;
  };
  await Promise.all([some(), some(), some(), some()]);
  return all;
}

/** Each library from the first of its servers that has it, where none of its addresses is kept. @returns {Promise<Set<string>|null>} All their addresses; null where one could not be had */
async function keepLibraries(cache) {
  const theirs = new Set();
  for (const { tag: part, others } of Object.values(RB_LIBRARIES)) {
    const { src, integrity } = document.querySelector(`script[src*="${part}"]`);
    const addresses = [src, ...others];
    let there = (await Promise.all(addresses.map(url => cache.match(url, { ignoreVary: true })))).some(Boolean);
    for (const url of addresses) there = there || await keepFile(cache, url, { integrity });
    if (!there) return null;
    for (const url of addresses) theirs.add(url);
  }
  return theirs;
}

/** The compression plugins, all of them: an app has them before a file asks for one. */
async function keepPlugins() {
  const cache = await caches.open(COPY_LIBRARIES);
  for (const [name, integrity] of Object.entries(RB_PLUGIN_INTEGRITY)) {
    const url = `${RB_PLUGIN_BASE}libH5Z${name}.so`;
    if (!await cache.match(url, { ignoreVary: true })) await keepFile(cache, url, { integrity });
  }
}

/** The copy made whole, and then what only an earlier version used taken away. @returns {Promise<boolean>} Whether it is whole */
async function fillCopy() {
  const own = await caches.open(COPY_OWN), libraries = await caches.open(COPY_LIBRARIES);
  const page = await pageToKeep(own);
  if (!page) return false;
  const files = new Set([...page.named, ...[RB_LAZY_WORKER, RB_TREE_WORKER].map(at => new URL(at, COPY_PAGE).href), ...letterFiles(), ...filesFetched()]);
  if (!await keepFiles(own, files)) return false;
  const theirs = await keepLibraries(libraries);
  if (!theirs) return false;
  await own.put(COPY_PAGE, page.answer);
  await own.delete(COPY_NEXT);
  for (const { url } of await own.keys()) if (new URL(url).searchParams.has('v') && !files.has(url)) await own.delete(url);
  for (const { url } of await libraries.keys()) if (!theirs.has(url) && !url.startsWith(RB_PLUGIN_BASE)) await libraries.delete(url);
  return true;
}

/** Whether two files are the same, byte for byte. @param {ArrayBuffer} a @param {ArrayBuffer} b */
function sameBytes(a, b) {
  if (a.byteLength !== b.byteLength) return false;
  const [p, q] = [new Uint8Array(a), new Uint8Array(b)];
  return p.every((byte, i) => byte === q[i]);
}

/** Once a day: what the site has under the addresses of the files kept. One that has changed there is kept as it is now, for the next start. */
async function compareCopy() {
  const last = Number(localStorage.getItem(COPY_COMPARED_KEY));
  if (last && Math.abs(Date.now() - last) < COPY_COMPARED_EVERY) return;
  localStorage.setItem(COPY_COMPARED_KEY, String(Date.now()));
  if (!last) return;   // (the files have just come)
  const own = await caches.open(COPY_OWN);
  const urls = (await own.keys()).map(({ url }) => url).filter(url => new URL(url).searchParams.has('v'));
  for (let i = 0; i < urls.length; i += 6) {
    await Promise.all(urls.slice(i, i + 6).map(async (url) => {
      const answer = await fetch(url, { cache: 'no-cache', headers: { 'X-RB-Check': '1' } });
      if (!answer.ok || answer.redirected) throw new Error(`HTTP ${answer.status}`);
      const now = await answer.clone().arrayBuffer();
      const kept = await own.match(url, { ignoreVary: true });
      if (now.byteLength && kept && !sameBytes(now, await kept.arrayBuffer())) await own.put(url, answer);
    }));
  }
}

/** After the page's own start: the copy, whole and as the site has it. */
async function keepCopy() {
  try {
    await navigator.serviceWorker.register('./rb-sw.js', { scope: './rb' });
    if (!await fillCopy()) return;
    if (isApp()) await keepPlugins();
    await compareCopy();
  } catch (e) {
    // No network, no room, or a browser that keeps nothing (a private window): the page works as long as there is
    // a network, and the copy before this one stays where there is one
    ignoreFailure('keepCopy', e);
  }
}

if (keepsCopy()) window.addEventListener('load', () => { setTimeout(keepCopy, COPY_WAIT); }, { once: true });

/* ── as an app ──────────────────────────────────────────────────────────── */

/** The browser's offer to install the page, which it makes by an event, kept until somebody takes it up. @type {BeforeInstallPromptEvent|null} */
let _installOffer = null;

/** The line about the app on the start screen, there while the browser offers to install it. */
function showInstallLine() {
  document.getElementById('rbInstall').hidden = !_installOffer || isApp();
}

/** The browser's own question about it. */
async function installApp() {
  const offer = _installOffer;
  if (!offer) return;
  _installOffer = null;   // (it can be asked once; a browser that is told no may offer it again)
  await offer.prompt();
  showInstallLine();
}

/** The files that the computer opened the app with, or gave it while it was open. @param {FileSystemFileHandle[]} handles */
async function openLaunched(handles) {
  expectFile(`Opening ${handles.length === 1 ? handles[0].name : `${handles.length} files`}…`);
  const files = [], theirs = [];
  for (const handle of handles) {
    try {
      files.push(await handle.getFile());
      theirs.push(handle);
    } catch (err) {
      reportFailure('openLaunched', err, { told: notOpened(handle.name, err) });
    }
  }
  await openFiles(files, theirs);
  expectFile('');
}

/** The app's title bar in the colour of what is under it: as it will be, where the page is on its way from light to dark. */
function colourTitleBar() {
  let meta = document.querySelector('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = 'theme-color';
    document.head.append(meta);
  }
  meta.content = getComputedStyle(document.documentElement).getPropertyValue('--bg-primary').trim();
}

if (!rbInVsCode()) {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    _installOffer = event;
    showInstallLine();
  });
  window.addEventListener('appinstalled', () => {
    _installOffer = null;
    showInstallLine();
    if (keepsCopy()) keepPlugins().catch(e => ignoreFailure('appinstalled', e));
  });
  if ('launchQueue' in window) {
    window.launchQueue.setConsumer(({ files }) => { if (files && files.length) openLaunched([...files]); });
  }
  if (isApp()) {
    colourTitleBar();
    EventBus.on('theme:changed', colourTitleBar);
  }
}
