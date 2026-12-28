#!/usr/bin/env node
/* What the page is made of (rtm/js/rtm-parts.js), as rtm-ui-offline.js keeps it for work without a network. On small texts
   made up here: what a page, a stylesheet, a manifest, a worker, a module and a script each name, in which order they are
   gone through, and that what is known of them stands in for their texts. On the page's own sources: every file that they
   name is there and holds something, nothing goes by two addresses, what is known of them gives the same list, and no file
   that a script of the page's has in quotes, however it is written, or hands to what fetches one, is left out of it. */
'use strict';
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..');
const P = require(path.join(root, 'rtm/js/rtm-parts.js'));

let checks = 0;
const failed = [];
function check(label, got, want = true) {
  checks += 1;
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : `: ${JSON.stringify(got)} (expected ${JSON.stringify(want)})`}`);
  if (!ok) failed.push(label);
}

const SITE = 'https://site.test/';
const PAGE = `${SITE}rtm.html`;
const short = (url) => url.replace(SITE, '');
const named = (at, text, late) => P.named(SITE + at, text, PAGE, late).map(({ url, late: when }) => [short(url), when]);

(async () => {
  console.log('--- what each kind of file names ---');
  const HTML = `<!doctype html><html lang="en" data-build="20990101a"><head>
    <link rel="canonical" href="https://elsewhere.test/rtm.html">
    <link rel="stylesheet" href="./rtm/css/rtm.css?v=1"><link rel="preload" href="./vendors/js/big.js?v=2" as="script" fetchpriority="low">
    <link rel="icon" href="./resources/images/a.png" sizes="32x32"><link rel="apple-touch-icon" href="./resources/images/b.png">
    <link rel="manifest" href="./rtm/rtm.webmanifest"><link rel="next" href="./other.html">
    <!-- <script src="./rtm/js/old.js?v=1"></script> --></head>
    <body><img class="mark" src="./resources/images/c.svg" alt=""><a href="./other.html">other</a>
    <script src="./rtm/js/one.js?v=3"></script><script>inline('./rtm/js/not-this.js')</script><script src="https://cdn.test/lib.js"></script></body></html>`;
  check('the page: its styles, what it fetches ahead, icons, manifest, pictures and scripts; no link, nothing commented out, nothing of another site\'s',
    P.ofPage(HTML, PAGE).map(short), ['rtm/css/rtm.css?v=1', 'vendors/js/big.js?v=2', 'resources/images/a.png', 'resources/images/b.png', 'rtm/rtm.webmanifest',
      'resources/images/c.svg', 'rtm/js/one.js?v=3']);
  check('  and which version it is', { ...P.versionOf(HTML, PAGE), files: P.versionOf(HTML, PAGE).files.length }, { build: '20990101a', files: 7 });
  check('  a page of another site\'s, or an error\'s, is no version', P.versionOf('<html><body>404</body></html>', PAGE), { build: '', files: [] });
  check('a stylesheet, by url(), from where it is itself',
    named('resources/css/a.css', '@font-face { src: url("../../vendors/font/x.woff2") format("woff2"), url(../y.woff2); } i { background: url(data:image/png;base64,AA) }', false),
    [['vendors/font/x.woff2', false], ['resources/y.woff2', false]]);
  check('a manifest, its icons', named('rtm/rtm.webmanifest', '{ "start_url": "../rtm.html", "icons": [{ "src": "../resources/images/i.png" }] }', false), [['resources/images/i.png', false]]);
  check('a worker, what it brings in, over several lines and in either quotes',
    named('rtm/js/w.js', "/* head */\nimportScripts(\n  '../../resources/js/a.js?v=1',\n  \"./b.js?v=2\",\n);", false), [['resources/js/a.js?v=1', false], ['rtm/js/b.js?v=2', false]]);
  check('  which is late when the worker is', named('rtm/js/w.js', "importScripts('./b.js');", true), [['rtm/js/b.js', true]]);
  check('a module, what it imports and what it gives on',
    named('distributions/js/m.js', "import { a, b } from './a.js';\nimport * as c from '../../kompartment/src/c.js';\nimport './d.js';\nexport { e } from './e.js';\nexport const f = 'from nothing';\nimport {\n  g,\n} from './g.js';", true),
    [['distributions/js/a.js', true], ['kompartment/src/c.js', true], ['distributions/js/d.js', true], ['distributions/js/e.js', true], ['distributions/js/g.js', true]]);
  check('a script, the files that it has in quotes, from the page\'s folder: fetched late, but for the solver\'s worker, which is started with the page',
    named('rtm/js/s.js', "const A = './rtm/js/x.js?v=20260101a'; const B = `vendors/js/y.min.js`; const C = \"resources/js/z.js?v=2\"; new Worker('rtm/js/rtm-worker-entry.js?v=1'); const D = 'https://cdn.test/vendors/js/no.js'; const E = 'rtm/js/';", false),
    [['rtm/js/x.js?v=20260101a', true], ['vendors/js/y.min.js', true], ['resources/js/z.js?v=2', true], ['rtm/js/rtm-worker-entry.js?v=1', false]]);
  check('what comes with a file is told from what it asks for when it needs it',
    [P.named(`${SITE}rtm/js/w.js`, "importScripts('./b.js');\nconst X = 'rtm/js/x.js';", PAGE), P.named(`${SITE}rtm/js/m.js`, "import { a } from './a.js';\nconst Y = 'rtm/js/y.js';", PAGE)].map((all) => all.map(({ url, along }) => [short(url), along])),
    [[['rtm/js/b.js', true], ['rtm/js/x.js', false]], [['rtm/js/a.js', true], ['rtm/js/y.js', false]]]);
  check('an address that tells a version, by ?v= or by a number in the name, and one that does not',
    ['rtm/js/a.js?v=1', 'vendors/js/xlsx-0.20.3.full.min.js', 'distributions/js/dist.js', 'vendors/font/ibm-plex-sans/x-Latin1.woff2', 'resources/images/icon-512.png'].map((to) => P.lasting(SITE + to)), [true, true, false, false, false]);
  check('what others have made is not looked through', [P.names(`${SITE}vendors/js/a.js`), P.names(`${SITE}rtm/js/a.js?v=1`), P.names(`${SITE}rtm/css/a.css`), P.names(`${SITE}a.png`)], [false, true, true, false]);

  console.log('\n--- all of it gone through ---');
  const FILES = {
    'rtm/js/one.js?v=1': "const LATE = 'rtm/js/late.js?v=1'; const W = 'rtm/js/rtm-worker-entry.js?v=1'; const P = 'vendors/js/lib.js';",
    'rtm/js/two.js?v=1': "const AGAIN = 'rtm/js/late.js?v=1'; const ONE = 'rtm/js/one.js?v=1';",
    'rtm/js/rtm-worker-entry.js?v=1': "importScripts('./inner.js?v=1');",
    'rtm/js/inner.js?v=1': '',
    'rtm/js/late.js?v=1': "const DEEP = 'rtm/js/deep.js?v=1'; const ONE = 'rtm/js/one.js?v=1';",
    'rtm/js/deep.js?v=1': "const NONE = 'rtm/js/none.js?v=1';",
    'vendors/js/lib.js': "const X = 'rtm/js/not-looked-through.js';",
  };
  const order = [];
  const seen = await P.walk([{ url: `${SITE}rtm/js/one.js?v=1`, late: false }, { url: `${SITE}rtm/js/two.js?v=1`, late: false }], async (url, late) => {
    order.push([short(url), late]);
    return FILES[short(url)] === undefined ? null : FILES[short(url)];
  }, PAGE);
  check('each is read once, and all that is needed at once before the first that is late', order, [['rtm/js/one.js?v=1', false], ['rtm/js/two.js?v=1', false],
    ['rtm/js/rtm-worker-entry.js?v=1', false], ['rtm/js/inner.js?v=1', false], ['rtm/js/late.js?v=1', true], ['vendors/js/lib.js', true], ['rtm/js/deep.js?v=1', true], ['rtm/js/none.js?v=1', true]]);
  check('  and is in what comes back, with whether it is late', [...seen].map(([url, late]) => [short(url), late]).sort(), [...order].sort());
  // What is known of each, taken down as it was read, and given in place of its text.
  const first = P.known('');
  for (const to of Object.keys(FILES)) if (P.names(SITE + to)) first.add(SITE + to, 'v', P.named(SITE + to, FILES[to], PAGE));
  const saved = first.text(new Set(Object.keys(FILES).map((to) => SITE + to)));
  const second = P.known(saved);
  const again = [];
  const by = await P.walk([{ url: `${SITE}rtm/js/one.js?v=1`, late: false }, { url: `${SITE}rtm/js/two.js?v=1`, late: false }], async (url, late) => {
    again.push([short(url), late]);
    return P.names(url) ? second.of(url, 'v', late) : null;
  }, PAGE);
  check('  and so it is by what is known of them, without a text', [again, [...by]], [order, [...seen]]);
  check('  known by the mark that it was read under, and by no other, nor without one', [second.of(`${SITE}rtm/js/late.js?v=1`, 'v').length, second.of(`${SITE}rtm/js/late.js?v=1`, 'w'), second.of(`${SITE}rtm/js/late.js?v=1`, ''), second.of(`${SITE}rtm/js/late.js?v=2`, 'v')], [2, null, null, null]);
  first.add(`${SITE}distributions/js/m.js`, '', []);
  check('    (one read under none is not known afterwards)', first.of(`${SITE}distributions/js/m.js`, ''), null);
  second.drop(`${SITE}rtm/js/late.js?v=1`);
  check('  one that has been dropped is not', second.of(`${SITE}rtm/js/late.js?v=1`, 'v'), null);
  check('  what is saved is of the files asked for alone', JSON.parse(first.text(new Set([`${SITE}rtm/js/one.js?v=1`, `${SITE}rtm/js/other.js`]))).map(([url]) => short(url)), ['rtm/js/one.js?v=1']);
  check('  and what is no list is as none', ['', '{', 'null', '{"a":1}', '[1]', '[["x"]]'].map((bad) => { const k = P.known(bad); return [k.of('x', 'v'), k.text(new Set())]; }).every(([has, text]) => has === null && text === '[]'));
  let stopped = '';
  try { await P.walk([{ url: `${SITE}rtm/js/one.js?v=1`, late: false }], async () => { throw new Error('no room'); }, PAGE); } catch (e) { stopped = e.message; }
  check('  a reading that fails ends it', stopped, 'no room');

  console.log('\n--- the page as it is ---');
  const fileOf = (url) => path.join(root, decodeURIComponent(new URL(url).pathname));
  const text = (url) => fs.readFileSync(fileOf(url), 'utf8');
  const html = fs.readFileSync(path.join(root, 'rtm.html'), 'utf8');
  // The examples' pictures have their addresses put together as the page runs (rtm-ui-gallery.js gives them to the page).
  const Examples = fs.readdirSync(path.join(root, 'rtm/images/examples')).filter((f) => /\.webp$/.test(f)).map((f) => ({ url: `${SITE}rtm/images/examples/${f}`, late: true }));
  const gone = [];
  let bytes = 0;
  const all = await P.walk([...P.ofPage(html, PAGE).map((url) => ({ url, late: false })), ...Examples], async (url) => {
    const has = fs.existsSync(fileOf(url)) && fs.statSync(fileOf(url)).size;
    if (!has) { gone.push(short(url)); return null; }
    bytes += has;
    return P.names(url) ? text(url) : null;
  }, PAGE);
  const list = [...all.keys()];
  const told = P.known('');
  for (const url of list) if (P.names(url)) told.add(url, 'v', P.named(url, text(url), PAGE));
  const noted = told.text(all);
  const known = P.known(noted);
  const byList = await P.walk([...P.ofPage(html, PAGE).map((url) => ({ url, late: false })), ...Examples], async (url, late) => (P.names(url) ? known.of(url, 'v', late) : null), PAGE);
  check(`what is known of the page's own files gives the same list as their texts (${(noted.length / 1e3).toFixed(0)} kB for ${(list.filter(P.names).reduce((sum, url) => sum + text(url).length, 0) / 1e6).toFixed(1)} MB of them)`, [[...byList], noted.length < 60e3], [[...all], true]);
  check(`every file that the sources name is there and holds something (${list.length} files, ${(bytes / 1e6).toFixed(1)} MB)`, [gone, list.length > 140], [[], true]);
  const at = new Map();
  for (const url of list) at.set(new URL(url).pathname, [...(at.get(new URL(url).pathname) || []), short(url)]);
  check('none goes by two addresses, as one would whose stamp was changed in one place and not in another', [...at.values()].filter((some) => some.length > 1), []);

  // Every script tag, read another way than ofPage reads them.
  const tags = html.split('<script').slice(1).filter((s) => /^[^>]*\ssrc=/.test(s)).map((s) => /src="\.\/([^"]+)"/.exec(s)[1]);
  check(`all of the page's own scripts, needed at once (${tags.length})`, [tags.filter((to) => all.get(SITE + to) !== false), tags.length > 60], [[], true]);
  const needs = (to) => list.find((url) => new URL(url).pathname === `/${to}`);
  const AT_ONCE = ['rtm/js/rtm-worker-entry.js', 'rtm/js/rtm-model.js', 'vendors/js/plotly-2.27.0.min.js', 'rtm/rtm.webmanifest', 'resources/images/rtm-icon-512.png', 'vendors/font/ibm-plex-sans/IBMPlexSans-Regular-Latin1.woff2'];
  check('  its solver\'s worker, the charts, the letters and the app\'s icons with them', AT_ONCE.map((to) => all.get(needs(to))), AT_ONCE.map(() => false));
  const LATE = ['rtm/js/rtm-phreeqc-worker.js', 'rtm/js/rtm-phreeqc.js', 'vendors/phreeqc/phreeqc.js', 'vendors/phreeqc/phreeqc-dat.js', 'rtm/js/rtm-gsa/indices.js', 'distributions/js/dist.js',
    'distributions/js/sampling.js', 'distributions/js/special.js', 'kompartment/src/domain/gsa.js', 'vendors/js/jszip-3.10.1.min.js', 'vendors/js/xlsx-0.20.3.full.min.js', 'resources/js/xlsxwrite.js',
    'simplefunctions/js/sf-model.js', 'simplefunctions/js/sf-data.js', 'simplefunctions/js/sf-io.js', 'rtm/js/rtm-sf-phreeqc.js', 'rtm/js/rtm-mix.js'];
  check('PHREEQC, the sensitivity indices, the distributions, the libraries and the Simple Functions, all fetched late', LATE.map((to) => [to, all.get(needs(to))]).filter(([, late]) => late !== true), []);

  // Whatever has the form of a file's name between quotes in any of them, and is a file of the site's: in the list, under that
  // very address where it says a version. (The service worker is kept by the browser itself.)
  const left = [];
  for (const url of list.filter((u) => P.names(u) && /\.js$/.test(new URL(u).pathname))) {
    const bare = text(url).replace(/\/\*[\s\S]*?\*\//g, '');
    for (const [, to] of bare.matchAll(/['"`]([^'"`\s]+\.(?:js|mjs|css|wasm|json|svg|png|webp|woff2|dat|html)(?:\?[^'"`\s]*)?)['"`]/g)) {
      if (/^[a-z]+:|\$\{/.test(to)) continue;
      for (const from of [PAGE, url]) {
        const one = new URL(to, from);
        if (one.origin !== new URL(SITE).origin || /\.html$/.test(one.pathname) || !fs.existsSync(fileOf(one.href)) || fs.statSync(fileOf(one.href)).isDirectory()) continue;
        if (one.pathname !== '/rtm-sw.js' && (one.search ? !all.has(one.href) : !at.has(one.pathname))) left.push([short(url).split('?')[0], to]);
      }
    }
  }
  check('no file of the site\'s that one of its scripts has in quotes is left out', left, []);

  // What hands an address to one that fetches it: a file's name in quotes, or a constant that holds one.
  const unknown = [];
  let calls = 0;
  const KNOWN = new Set(['src', 'place.src', 'href']);   // (their own words for what they are given)
  for (const url of list.filter((u) => /\/rtm\/js\/rtm-/.test(u))) {
    const bare = text(url).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    for (const [, how, what] of bare.matchAll(/\b(?<!function )(loadPart|loadModule|loadScript|new Worker|import)\(([^,)]+)[,)]/g)) {
      calls += 1;
      if (/^'[^']+'$/.test(what) || KNOWN.has(what)) continue;
      const held = new RegExp(`\\b${what}\\s*=\\s*(['"\`])([^'"\`]+)\\1`).exec(bare) || new RegExp(`\\b${what}\\s*=\\s*(['"\`])([^'"\`]+)\\1`).exec(list.filter((u) => /\/rtm\/js\/rtm-/.test(u)).map(text).join('\n'));
      if (!held || !all.has(new URL(held[2], PAGE).href)) unknown.push([short(url).split('?')[0], how, what]);
    }
  }
  check(`what fetches a file is given one that the list has (${calls} places)`, [unknown, calls > 12], [[], true]);

  const kinds = new Map();
  for (const [url, late] of all) kinds.set(P.kindOf(url, late), (kinds.get(P.kindOf(url, late)) || 0) + 1);
  check('each belongs to a kind that a person is told of, and none to "the other parts"', [[...kinds.keys()].filter((k) => !P.KINDS.includes(k)), P.KINDS.filter((k) => !kinds.has(k))],
    [[], ['The other parts that are fetched when they are first used']]);
  console.log(`      ${[...kinds].map(([k, n]) => `${k}: ${n}`).join('; ')}`);

  // What the page says it is to the browser, for an app.
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'rtm/rtm.webmanifest'), 'utf8'));
  const from = (to) => short(new URL(to, `${SITE}rtm/rtm.webmanifest`).href);
  check('the manifest begins with the page, inside its own scope, and gives the computer the kinds of files that Open… takes',
    [from(manifest.start_url), from(manifest.scope), from(manifest.start_url).startsWith(from(manifest.scope)), manifest.file_handlers.map((h) => from(h.action)),
      manifest.file_handlers.flatMap((h) => Object.values(h.accept).flat()).filter((e) => !/id="rtmFile"[^>]*accept="([^"]*)"/.exec(html)[1].split(',').includes(e))],
    ['rtm.html', 'rtm', true, ['rtm.html'], []]);
  const size = (file) => { const b = fs.readFileSync(path.join(root, file)); return `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`; };
  check('  its icons have the sizes that it says', manifest.icons.map((i) => size(from(i.src)) === i.sizes), [true, true, true]);
  const sw = fs.readFileSync(path.join(root, 'rtm-sw.js'), 'utf8');
  const js = fs.readFileSync(path.join(root, 'rtm/js/rtm-ui-offline.js'), 'utf8');
  check('the page and its service worker speak of one copy, by the same name and the same two places in it',
    [/const COPY = '([^']+)'/.exec(sw)[1] === require(path.join(root, 'rtm/js/rtm-store.js')).COPY && /const \{ COPY \} = RtmStore;/.test(js), /NEXT = `\$\{PAGE\}\?next`/.test(sw), /NEXT = `\$\{PAGE\}\?next`/.test(js), /x-rtm-copy/.test(sw), /'X-RTM-Copy'/.test(js)],
    [true, true, true, true, true]);

  console.log(`\n${checks - failed.length} of ${checks} checks passed`);
  if (failed.length) { console.log(`FAILED: ${failed.join('; ')}`); process.exitCode = 1; }
})();
