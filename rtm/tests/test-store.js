#!/usr/bin/env node
/* All that the page keeps in the browser, forgotten at once (rtm/js/rtm-store.js), on a stand-in for the browser: asked
   for in one page, done as the next is loaded, and only then; what is the site's own stays; a browser that gives the page
   nothing. And that each name the page's scripts keep anything under is among those it takes away. */
'use strict';
const fs = require('fs');
const path = require('path');

const at = (...p) => path.join(__dirname, '..', ...p);
const RtmStore = require(at('js', 'rtm-store.js'));

let checks = 0;
const failed = [];
function check(label, got, want = true) {
  checks += 1;
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : `: ${JSON.stringify(got)} (expected ${JSON.stringify(want)})`}`);
  if (!ok) failed.push(label);
}

/** What localStorage is to a script: its keys are its own names. */
function box(things) {
  const b = Object.create({
    getItem(key) { return Object.prototype.hasOwnProperty.call(this, key) ? this[key] : null; },
    setItem(key, value) { this[key] = String(value); },
    removeItem(key) { delete this[key]; },
  });
  return Object.assign(b, things);
}
/** A browser with the page in it: what it was told to take away is in `gone`. */
function browser() {
  const gone = { stores: [], caches: [], workers: [] };
  const loaded = [];
  const worker = (scope) => ({ scope, async unregister() { gone.workers.push(scope); } });
  return {
    gone,
    load: async () => { for (const f of loaded) await f(); },
    document: {},
    location: { href: 'https://x.test/rtm.html#help-top' },
    localStorage: box({ 'kvot-rtm-v1': 'a', 'kvot-rtm-phreeqc-v1': 'b', 'kvot.rtm.full': '1', 'kvot-theme': 'dark', 'kvot-rtmx': 'another\'s', facsimile: 'x' }),
    sessionStorage: box({ 'kvot-rtm-v1': 'a', other: 'y' }),
    indexedDB: { deleteDatabase(name) { gone.stores.push(name); } },
    // (what is being put in it as it is taken away begins it again, once)
    caches: { async delete(name) { gone.caches.push(name); return gone.caches.length < 3; } },
    navigator: { serviceWorker: { async getRegistrations() { return [worker('https://x.test/rtm'), worker('https://x.test/pylab')]; } } },
    addEventListener(kind, f) { if (kind === 'load') loaded.push(f); },
  };
}

(async () => {
  console.log('--- all of it forgotten ---');
  {
    const b = browser();
    check('nobody has asked: nothing is taken', [RtmStore.forgetNow(b), Object.keys(b.localStorage).length, b.gone], [false, 6, { stores: [], caches: [], workers: [] }]);
    RtmStore.forgetNext(b);
    check('asked for, and nothing has gone yet', [Object.keys(b.localStorage).length, b.gone.stores], [6, []]);
    // What the page writes as it is left goes too.
    b.localStorage.setItem('kvot-rtm-aside-v1', 'written as the page was left');
    check('as the page is loaded again it goes', RtmStore.forgetNow(b));
    check('  the page\'s own keys, and no other\'s', [Object.keys(b.localStorage), Object.keys(b.sessionStorage)], [['kvot-theme', 'kvot-rtmx', 'facsimile'], ['other']]);
    check('  its stores', b.gone.stores, RtmStore.STORES);
    check('  the copy of the page not before the page has its files', [b.gone.caches, b.gone.workers], [[], []]);
    await b.load();
    check('  and then, until it stays gone, with the worker that gives it, and no other page\'s', [b.gone.caches, b.gone.workers], [[RtmStore.COPY, RtmStore.COPY, RtmStore.COPY], ['https://x.test/rtm']]);
    check('once: the next time the page is loaded it is not done again', RtmStore.forgetNow(b), false);
  }
  {
    const b = browser();
    for (const name of ['localStorage', 'indexedDB', 'caches']) Object.defineProperty(b, name, { get() { throw new Error('the browser does not let the page have it'); } });
    b.navigator = {};
    RtmStore.forgetNext(b);
    check('a browser that keeps some of it from the page: what there is goes, and nothing breaks', [RtmStore.forgetNow(b), await b.load(), Object.keys(b.sessionStorage)], [true, null, ['other']]);
    let threw = '';
    try { RtmStore.forgetNext({ get sessionStorage() { throw new Error('no'); } }); } catch (e) { threw = e.message; }
    check('  one that keeps nothing says so when it is asked', threw, 'no');
  }
  check('and here, where there is no page, nothing was', RtmStore.forgotten, false);

  console.log('\n--- the names ---');
  {
    const files = [...fs.readdirSync(at('js')).filter((f) => /\.js$/.test(f)).map((f) => at('js', f)), at('..', 'rtm-sw.js')];
    const texts = files.map((f) => [path.basename(f), fs.readFileSync(f, 'utf8')]);
    const named = texts.flatMap(([file, text]) => [...text.matchAll(/'(kvot[-.]rtm[-.][\w.-]+)'/g)].map((m) => [file, m[1]]));
    const opened = texts.flatMap(([file, text]) => [...text.matchAll(/^\s*const DB = '([^']+)';/gm)].map((m) => [file, m[1]]));
    check(`each store that a script opens is among them (${opened.length})`, [opened.map(([, name]) => name).sort(), opened.length > 3], [[...RtmStore.STORES].sort(), true]);
    check(`and each key (${named.length} places)`, named.filter(([, name]) => !RtmStore.KEYS.test(name) && !RtmStore.STORES.includes(name)), []);
    const keeps = texts.filter(([, text]) => /\b(?:local|session)Storage\.setItem\(/.test(text)).map(([file, text]) => [file, [...text.matchAll(/\bStorage\.setItem\((\w+)/gi)].map((m) => m[1])]);
    const loose = keeps.flatMap(([file, keys]) => keys.filter((k) => k !== 'key').filter((k) => {
      const [, value = ''] = new RegExp(`const ${k} = '([^']+)'`).exec(texts.find(([f]) => f === file)[1]) || [];
      return !RtmStore.KEYS.test(value);
    }).map((k) => `${file}: ${k}`));
    check(`nothing is written under a name that is not the page's (${keeps.length} files write)`, [loose, keeps.length > 4], [[], true]);
    const copies = texts.filter(([, text]) => /caches\.open\(/.test(text)).map(([file, text]) => [file, (/const COPY = '([^']+)'|const \{ COPY \} = (RtmStore);/.exec(text) || []).slice(1).find(Boolean)]);
    check('the copy of the page has one name, for its worker and for the page', [copies.map(([, name]) => name).sort(), copies.length], [['RtmStore', RtmStore.COPY].sort(), 2]);
  }

  console.log(`\n${checks - failed.length} of ${checks} checks passed`);
  if (failed.length) { console.log(`failed: ${failed.join('; ')}`); process.exitCode = 1; }
})();
