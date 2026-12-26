/* ==========================================================================
   THE LIBRARIES FROM OTHER SERVERS

   Four that the site does not keep itself: HDF5 (h5wasm), the charts
   (Plotly), zip files, which a workbook is one of (JSZip), and the boxes that
   are dragged (SortableJS). Each has its tag in rb.html, asked for beside all
   else (async), so that the page is shown and can be used while they come.
   What needs one waits for it here (waitForLibrary).

   A server may not have it for this reader: it is down, a firewall is in
   between, or it says nothing at all. The same file is then asked for from
   another server. That it is the same is what the tag's integrity hash is
   for, which goes with every request: a browser runs nothing else. Where none
   of them has it, whoever waited is told so in words, and the next to ask has
   all of them tried again.
   ========================================================================== */

'use strict';   // see the script manifest in rb.html for why

/**
 * @typedef {Object} Library
 * @property {string} name - What it is, in words
 * @property {string} global - The name it puts on window
 * @property {string} tag - What tells its tag in rb.html from the others: a part of its address
 * @property {string[]} others - The same file on other servers
 */

/** @type {Object<string, Library>} */
const RB_LIBRARIES = Object.freeze({
  h5wasm: {
    name: 'the HDF5 library (h5wasm)', global: 'h5wasm', tag: '/h5wasm.js',
    others: ['https://unpkg.com/h5wasm@0.10.3/dist/iife/h5wasm.js'],
  },
  plotly: {
    name: 'the chart library (Plotly)', global: 'Plotly', tag: '/plotly-2.27.0.min.js',
    others: ['https://cdn.jsdelivr.net/npm/plotly.js-dist-min@2.27.0/plotly.min.js',
      'https://unpkg.com/plotly.js-dist-min@2.27.0/plotly.min.js'],
  },
  jszip: {
    name: 'the library for zip files (JSZip)', global: 'JSZip', tag: '/jszip.min.js',
    others: ['https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js',
      'https://unpkg.com/jszip@3.10.1/dist/jszip.min.js'],
  },
  sortable: {
    name: 'the library that moves the boxes (SortableJS)', global: 'Sortable', tag: '/Sortable.min.js',
    others: ['https://unpkg.com/sortablejs@1.15.0/Sortable.min.js'],
  },
});

/** How long a server has to begin with a library before it is asked whether it is there at all, and how long it has to answer that, in ms. */
const LIBRARY_PATIENCE = 8000, LIBRARY_ANSWER = 5000;

/** How each of the page's own tags ended, for one that ended before anybody waited for it. @type {WeakMap<Element, 'load'|'error'>} */
const _libraryTags = new WeakMap();
for (const end of ['load', 'error']) {
  // (neither event of a script goes further up than the script: they are heard on their way down)
  document.addEventListener(end, ({ target }) => {
    if (target instanceof HTMLScriptElement) _libraryTags.set(target, end);
  }, true);
}

/** Those being waited for. @type {Map<string, Promise<Object>>} */
const _librariesAsked = new Map();

/**
 * A library, once it is there.
 *
 * @param {string} key - One of RB_LIBRARIES
 * @returns {Promise<Object>} What it puts on window
 * @throws {Error} In words, where no server has it
 */
function waitForLibrary(key) {
  const { global } = RB_LIBRARIES[key];
  if (window[global]) return Promise.resolve(window[global]);
  if (!_librariesAsked.has(key)) {
    const asked = fetchLibrary(RB_LIBRARIES[key]);
    _librariesAsked.set(key, asked);
    asked.catch(() => {}).then(() => _librariesAsked.delete(key));
  }
  return _librariesAsked.get(key);
}

/** Its own tag first, and then the other servers. */
async function fetchLibrary({ name, global, tag: part, others }) {
  const tag = document.querySelector(`script[src*="${part}"]`);
  const failed = _libraryTags.get(tag) === 'error';   // (before anybody asked for it: the others first then)
  const late = [];   // of servers given up on: one may still come
  for (const address of !tag ? [] : failed ? [...others, tag.src] : [tag.src, ...others]) {
    const script = address === tag.src && !failed ? tag : libraryTag(address, tag);
    await Promise.race([scriptEnd(script), serverSilent(address, script), ...late]);
    if (window[global]) return window[global];
    late.push(new Promise((resolve) => { script.addEventListener('load', () => resolve(), { once: true }); }));
  }
  throw new Error(`${name.charAt(0).toUpperCase()}${name.slice(1)} could not be loaded: none of the servers that have it could be reached. Check the connection, and try again.`);
}

/** The library asked for from another address, or from its own once more: a tag like the page's, its integrity hash with it. */
function libraryTag(address, tag) {
  const { integrity } = tag;
  const script = document.createElement('script');
  Object.assign(script, { src: address, async: true, crossOrigin: 'anonymous', integrity });
  // (after the page's own, which is then the first of them that is found)
  tag.after(script);
  return script;
}

/** A script has run, or will not. @returns {Promise<void>} */
function scriptEnd(script) {
  if (_libraryTags.has(script)) return Promise.resolve();
  return new Promise((resolve) => {
    script.addEventListener('load', () => resolve(), { once: true });
    script.addEventListener('error', () => resolve(), { once: true });
  });
}

/**
 * A server that has not sent a library in LIBRARY_PATIENCE is slow, and is
 * waited for, or it is not there: then a request for nothing but the file's
 * size goes unanswered too, and there is no use in waiting for the script,
 * which a browser goes on doing for minutes.
 *
 * @returns {Promise<void>} Resolved once the server is taken to be gone, and never otherwise
 */
async function serverSilent(address, script) {
  await new Promise(resolve => { setTimeout(resolve, LIBRARY_PATIENCE); });
  if (_libraryTags.has(script)) return new Promise(() => {});
  const giveUp = new AbortController();
  const timer = setTimeout(() => giveUp.abort(), LIBRARY_ANSWER);
  try {
    await fetch(address, { method: 'HEAD', mode: 'no-cors', cache: 'no-store', signal: giveUp.signal });
  } catch (e) {
    ignoreFailure('serverSilent', e);
    return undefined;
  } finally {
    clearTimeout(timer);
  }
  return new Promise(() => {});   // it answers: the library is on its way
}
