#!/usr/bin/env node
/* ==========================================================================
   BUILD: rb.html INTO A VS CODE WEBVIEW

       node build.mjs

   Writes media/ (the page, as the webview gets it) and node/ (h5wasm's Node
   build, for the reader) from the site's own files, so the extension shows
   exactly what kvotab.se shows. Nothing here is edited by hand; run it again
   after a change to rb.html or its scripts.

   What it does to the page, and nothing more:
     * every script and stylesheet is served from the extension, the CDN ones
       from copies that must match the hashes rb.html pins (the page keeps its
       integrity attributes, so the browser checks them again);
     * of the four inline scripts, the Excel flag becomes a file, since the
       webview's policy runs no inline script. The other three are dropped:
       the theme one, because early.js themes; the one that puts the site's
       policy in, because the webview has a stricter policy; and the header
       one, which draws only the site's header, navigation, footer and map;
     * the page is in rb.css's full window (no site header or footer), and its
       files bar is the webview's: no kvot mark and no full window button,
       Add Files for the Open menu, whose other ways (a URL, Google Drive, the
       sample data, this extension's download) are the site's, and a
       light/dark toggle for the site's switch. So is its start screen, which
       a view has until its file is open and again once the last is closed:
       it waits for the file, and has Add Files and none of the site's other
       ways in. The help's own text tells the two apart by itself (the lines
       of class rb-site-only and rb-vscode-only, in rb-help.js);
     * the workers the page starts are bundled as source, which is how
       webview/early.js starts them.

   It refuses to build, rather than guess, when rb.html no longer looks as
   described here, when a pinned file does not match its hash, when a script
   names a CDN file that is not bundled, or when rb-lazy-worker.js has changed
   since src/reader.mjs was last compared with it.
   ========================================================================== */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const MEDIA = path.join(HERE, 'media');
const NODE_OUT = path.join(HERE, 'node');
const CACHE = path.join(HERE, '.cache');

/*
  rb-lazy-worker.js as it was when src/reader.mjs was last checked against it
  (test/test-reader.py). If the worker's answers change, the reader's must
  change with them: compare, then put the new hash here.
*/
const READER_MIRRORS = {
  'rb/js/rb-lazy-worker.js': 'sha256-zhji5baid9McRCT/gh80FjTuyJmbf8UI3+b79rePc5c='
};

/* Files the site does not load but the extension ships, pinned here. */
const EXTRA = [
  { url: 'https://cdn.jsdelivr.net/npm/h5wasm@0.10.3/dist/node/hdf5_hl.js', to: 'node/h5wasm/hdf5_hl.js',
    integrity: 'sha384-QKBAPPTKU9XHH3lAoW5hl4rfG/HPYTKR/DL0ACyi7nPmCt/GnloB2C6tDRZg/41x' },
  { url: 'https://cdn.jsdelivr.net/npm/h5wasm@0.10.3/dist/node/hdf5_util.js', to: 'node/h5wasm/hdf5_util.js',
    integrity: 'sha384-AVanQsMzkodQFWEOGoE6PzX1XzHnUG4IbSjwE8Om6l1Lckxmx9NMKL1JP6wue6by' }
];

/* The files bar in the webview: Add Files for the site's Open menu, and the
   extension's light/dark toggle (early.js switches) for the site's switch. */
const ADD_FILES = '<button type="button" class="rb-open-btn rb-vscode-add" data-on-click="openFilePicker">Add Files</button>';
const THEME_TOGGLE = '<button type="button" class="rb-theme-toggle" data-on-click="vscode:toggleTheme" title="Switch between light and dark" aria-label="Switch between light and dark"><span class="rb-ico" aria-hidden="true"></span></button>';

/* The start screen in the webview. A view is made for a file, so it begins by waiting
   for that one (webview/late.js says when it has come, or will not); the rest is for a
   reader who has closed every file in it. */
const START_WAITS = '<p class="rb-start-wait" id="rbExpected" role="status">Opening the file…</p>';
const START_WAYS = `<div class="rb-start-head">
          <h2 id="rbStartTitle">No file is open here</h2>
          <p>Open one from the Explorer, or add some to this view: files dropped on it are added too.</p>
        </div>
        <div class="rb-start-open">
          <button type="button" class="rb-start-choose" data-on-click="openFilePicker">Add Files</button>
        </div>
        `;

/* What the script with the site's policy must be to be dropped. */
const SITE_POLICY = `document.currentScript.replaceWith(Object.assign(document.createElement('meta'), { httpEquiv: 'Content-Security-Policy', content: "base-uri 'self'; object-src 'none'" }));`;

/* What the header script must be, and all it may be, to be dropped: the site's chrome. */
const SITE_CHROME = ["KVOT.renderHeader('Data Browser')", "KVOT.renderNav('rb.html')", 'KVOT.renderFooter()', "KVOT.initMap('kvotmap')"];

const CDN = /^https:\/\/(cdn\.jsdelivr\.net|cdnjs\.cloudflare\.com|cdn\.plot\.ly)\//;

/* ── small tools ──────────────────────────────────────────────────────── */

function fail(message) {
  console.error(`\nbuild.mjs: ${message}\n`);
  process.exit(1);
}

function sri(bytes, algorithm = 'sha384') {
  return `${algorithm}-${crypto.createHash(algorithm).update(bytes).digest('base64')}`;
}

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel));
}

function write(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, data);
}

function once(text, find, replace, what) {
  const n = text.split(find).length - 1;
  if (n !== 1) fail(`${what}: expected the text once, found it ${n} times. Has the page changed?`);
  return text.replace(find, () => replace);
}

/** The text from `start` up to `end` (kept), which must each be there once, replaced. */
function between(text, start, end, replace, what) {
  if (text.split(start).length !== 2 || text.split(end).length !== 2) fail(`${what}: its bounds are not there once each. Has the page changed?`);
  const a = text.indexOf(start), b = text.indexOf(end);
  if (b < a) fail(`${what}: its bounds are out of order`);
  return text.slice(0, a) + replace + text.slice(b);
}

function attr(tag, name) {
  const m = tag.match(new RegExp(`\\s${name}\\s*=\\s*"([^"]*)"`, 'i'));
  return m ? m[1] : null;
}

// jsDelivr makes some files itself -- a .min.js the package does not have, a
// +esm bundle -- and may make them again with another tool, which changes their
// hash: on 2026-11-17 h5wasm.min.js came back from esbuild, and the page's pin
// refused it. Such a file says so in its first comment. Pin the package's own.
function madeByJsdelivr(bytes) {
  return /^\/\*\*[\s\S]{0,300}?(?:Minified|Bundled) by jsDelivr/.test(bytes.subarray(0, 400).toString('latin1'));
}

/** A pinned file: from the cache, from the repo's own copy, or downloaded; always checked. */
async function pinned(url, integrity) {
  const bytes = await pinnedBytes(url, integrity);
  if (madeByJsdelivr(bytes)) fail(`${url} is a file jsDelivr makes itself, and its hash can change: pin the package's own file`);
  return bytes;
}

async function pinnedBytes(url, integrity) {
  const algorithm = integrity.split('-')[0];
  const cached = path.join(CACHE, url.replace(/^https:\/\//, ''));
  const candidates = [cached];
  // Plotly is in the repo already (vendors/js), byte for byte the CDN's.
  candidates.push(path.join(ROOT, 'vendors', 'js', path.basename(url)));
  for (const file of candidates) {
    if (fs.existsSync(file)) {
      const bytes = fs.readFileSync(file);
      if (sri(bytes, algorithm) === integrity) return bytes;
    }
  }
  process.stdout.write(`  downloading ${url}\n`);
  const response = await fetch(url);
  if (!response.ok) fail(`${url}: HTTP ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  const got = sri(bytes, algorithm);
  if (got !== integrity) fail(`${url} does not match its pin: got ${got}, expected ${integrity}`);
  write(cached, bytes);
  return bytes;
}

function vendorPath(url) {
  return path.join(MEDIA, 'vendor', url.replace(/^https:\/\//, '').split(/[?#]/)[0]);
}

function local(src) {
  return src.replace(/^\.\//, '').split(/[?#]/)[0];
}

/* ── the page ─────────────────────────────────────────────────────────── */

async function main() {
  const html = read('rb.html').toString('utf8');
  fs.rmSync(MEDIA, { recursive: true, force: true });
  fs.rmSync(NODE_OUT, { recursive: true, force: true });

  // Every mirror still what the reader was compared with.
  for (const [rel, pin] of Object.entries(READER_MIRRORS)) {
    const got = sri(read(rel), 'sha256');
    if (got !== pin) {
      fail(`${rel} has changed since src/reader.mjs was compared with it (now ${got}).\n`
        + 'Run test/test-reader.py; when the reader answers as the worker does, put the new hash in READER_MIRRORS.');
    }
  }

  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)].map(m => ({
    tag: m[0], attrs: m[1], body: m[2], src: attr(m[0], 'src'), integrity: attr(m[0], 'integrity')
  }));
  const inline = scripts.filter(s => !s.src);
  const xlsxFlag = inline.filter(s => s.body.includes('window.xlsxReady'));
  const themeBoot = inline.filter(s => s.body.includes("localStorage.getItem('kvot-theme')"));
  const header = inline.filter(s => s.body.includes('KVOT.renderHeader'));
  const policy = inline.filter(s => s.body.trim() === SITE_POLICY);
  if (inline.length !== 4 || xlsxFlag.length !== 1 || themeBoot.length !== 1 || header.length !== 1 || policy.length !== 1) {
    fail(`rb.html's inline scripts (${inline.length}) are not the four expected: the site's policy (word for word SITE_POLICY), the Excel flag, the theme and the header.`);
  }

  // The header script draws the site's header, navigation, footer and map,
  // none of which the webview has: it goes, once it is checked to do nothing
  // else, so that nothing added to it later is dropped unseen.
  const headerCalls = header[0].body.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '')
    .split(';').map(s => s.trim()).filter(Boolean);
  if (JSON.stringify(headerCalls) !== JSON.stringify(SITE_CHROME)) {
    fail(`rb.html's header script does more than draw the site's header, navigation, footer and map: ${headerCalls.join('; ')}`);
  }

  const generated = {
    'rb-vscode/xlsx-flag.js': `/* Generated by build.mjs from rb.html's inline script. */\n${xlsxFlag[0].body.trim()}\n`
  };

  const vendored = [];      // { url, file }
  const copied = new Set(); // repo-relative paths copied into media/
  let page = html;

  for (const s of scripts) {
    let replacement;
    if (s === themeBoot[0] || s === policy[0]) {
      replacement = '';
    } else if (s === xlsxFlag[0]) {
      replacement = '<script src="{{MEDIA}}/rb-vscode/xlsx-flag.js"></script>';
    } else if (s === header[0]) {
      replacement = '';
    } else if (CDN.test(s.src)) {
      if (!s.integrity) fail(`${s.src} is loaded from a CDN without an integrity pin`);
      vendored.push({ url: s.src, integrity: s.integrity });
      const rel = path.relative(MEDIA, vendorPath(s.src)).split(path.sep).join('/');
      replacement = s.tag.replace(s.src, `{{MEDIA}}/${rel}`);
    } else if (/^\.?\/?(?:resources|rb)\//.test(s.src)) {
      copied.add(local(s.src));
      replacement = s.tag.replace(s.src, `{{MEDIA}}/${local(s.src)}`);
    } else {
      fail(`a script from ${s.src} is neither bundled nor the site's own`);
    }
    page = once(page, s.tag, replacement, `the script ${s.src || 'inline'}`);
  }

  const styles = [...html.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*>/gi)].map(m => m[0]);
  if (styles.length !== 2) fail(`expected rb.html's two stylesheets, found ${styles.length}`);
  for (const tag of styles) {
    const href = attr(tag, 'href');
    copied.add(local(href));
    page = once(page, tag, `<link rel="stylesheet" href="{{MEDIA}}/${local(href)}">`, `the stylesheet ${href}`);
  }

  // The head: this page's policy and settings, then the page's own, less the site's.
  const head = page.match(/<head>([\s\S]*?)<\/head>/i);
  if (!head) fail('rb.html has no <head>');
  const keep = head[1]
    .replace(/<!--[\s\S]*?-->/g, '')
    .split('\n')
    .filter(line => /<script|<link rel="stylesheet"/.test(line))
    .map(line => line.trim())
    .filter(Boolean);
  page = page.replace(head[0], [
    '<head>',
    '  <meta charset="utf-8" />',
    '  <meta name="viewport" content="width=device-width,initial-scale=1"/>',
    '  <meta http-equiv="Content-Security-Policy" content="{{CSP}}">',
    '  <meta name="kvot-vscode" content="{{CONFIG}}">',
    '  <title>Data Browser</title>',
    '  <script src="{{MEDIA}}/rb-vscode/codec.js"></script>',
    '  <script src="{{MEDIA}}/rb-vscode/early.js"></script>',
    '  <script src="{{MEDIA}}/rb-vscode/workers.js"></script>',
    ...keep.map(line => `  ${line}`),
    '  <link rel="stylesheet" href="{{MEDIA}}/rb-vscode/rb-vscode.css">',
    '</head>'
  ].join('\n'));
  // In rb.css's full window from the start, the page without the site's header and footer; and with its file on the way.
  page = page.replace(/<html lang="en">/, '<html lang="en" class="rb-full rb-expecting" data-theme="{{THEME}}" data-theme-default="{{THEME}}">');
  if (!page.includes('data-theme="{{THEME}}"')) fail('rb.html\'s <html lang="en"> tag has changed');

  page = once(page, '<div id="kvotmap"></div>', '', 'the site map element');
  page = once(page, '<footer></footer>', '', 'the footer element');
  page = once(page, '<header></header>', '', 'the header element');
  // The files bar, the webview's way.
  page = once(page, '<a class="rb-homelink rb-fullonly" href="./index.html" title="kvot ab: the home page"><img src="./resources/images/kvot-logotype.svg" alt="kvot ab: the home page" width="20" height="20"></a>', '',
    'the kvot mark in the files bar');
  page = between(page, '<button type="button" class="rb-fullbtn"', '\n    </div>\n  </div>\n\n  <div class="container">', '', 'the full window button');
  // Add Files where the Open menu is, at the bar's right end before the light/dark switch,
  // in Open's own box (.rb-open), so that rb.css draws it as Open, not as the end's icons.
  page = between(page, '<div class="rb-open">', '<button type="button" class="theme-toggle rb-fullonly"',
    `<div class="rb-open">${ADD_FILES}</div>\n      `, 'the Open menu');
  page = once(page, '<button type="button" class="theme-toggle rb-fullonly" data-on-click="kvot:toggleTheme" title="Switch to dark mode" aria-label="Switch to dark mode">🌙</button>',
    THEME_TOGGLE, 'the light/dark switch in the files bar');
  // The start screen, the webview's way; what opens here stands in it as on the site.
  page = once(page, '<p class="rb-start-wait" id="rbExpected" role="status"></p>', START_WAITS, 'the line of a file that is on its way');
  page = between(page, '<div class="rb-start-head">', '<div class="rb-start-side">', START_WAYS, 'the start screen\'s ways in');
  page = between(page, '<!-- while the browser offers to install the page (rb-offline.js) -->', '\n          </div>\n        </div>\n      </div>\n    </section>', '', 'the line about the page as an app');
  for (const id of ['rbStart', 'rbStartTitle', 'rbExpected', 'recentFiles', 'rbHelpText']) {
    if (page.split(`id="${id}"`).length !== 2) fail(`the page has not one #${id}, which its scripts look for`);
  }
  page = once(page, '</body>', '  <script src="{{MEDIA}}/rb-vscode/late.js"></script>\n</body>', 'the end of the body');

  if (/<script(?![^>]*\ssrc=)[^>]*>/i.test(page)) fail('an inline script is left in the page');
  if (/\son[a-z]+\s*=\s*"/i.test(page)) fail('an inline event handler is in the page; the webview\'s policy would refuse it');

  /* ── the page's own files, and what they name ─────────────────────── */

  const sources = {};
  // Every file of the repository whose bytes go into media/: the build is
  // marked with local changes (its stamp ends in +) only when one of these,
  // rb.html or the extension's own files have some.
  const bundled = new Set(copied);
  for (const rel of [...copied]) {
    const bytes = read(rel);
    write(path.join(MEDIA, rel), bytes);
    if (rel.endsWith('.js')) sources[rel] = bytes.toString('utf8');
    if (rel.endsWith('.css')) {
      for (const m of bytes.toString('utf8').matchAll(/url\(\s*['"]?(?!data:)([^'")]+)['"]?\s*\)/g)) {
        const dep = path.posix.normalize(path.posix.join(path.posix.dirname(rel), m[1]));
        write(path.join(MEDIA, dep), read(dep));
        bundled.add(dep);
      }
    }
  }

  // The workers the scripts start, bundled as source for webview/early.js. The page
  // names each by a constant, which rb-offline.js keeps a copy by as well.
  const workers = {};
  for (const [rel, text] of Object.entries(sources)) {
    for (const [, word, address] of text.matchAll(/new Worker\(\s*(?:(\w+)|['"]([^'"]+)['"])/g)) {
      const at = address || (text.match(new RegExp(`^const ${word} = '([^']+)';`, 'm')) || [])[1];
      if (!at) fail(`${rel} starts a worker by ${word}, whose address is not beside it`);
      const wrel = local(at);
      if (!fs.existsSync(path.join(ROOT, wrel))) fail(`${rel} starts a worker ${at} that is not in the repo`);
      workers[wrel] = read(wrel).toString('utf8');
      bundled.add(wrel);
    }
  }
  if (!workers['rb/js/rb-lazy-worker.js'] || !workers['rb/js/tree-worker.js']) {
    fail(`expected the lazy-file and tree workers, found ${Object.keys(workers).join(', ') || 'none'}`);
  }
  generated['rb-vscode/workers.js'] = '/* Generated by build.mjs: the workers the page starts, as source (see early.js). */\n'
    + `self.KVOT_VSCODE_WORKER_SOURCES = ${JSON.stringify(workers)};\n`;
  for (const [rel, text] of Object.entries(workers)) {
    sources[rel] = text;
    write(path.join(MEDIA, rel), text);
  }

  // The compression plugins: rb-lazy.js's list, which the lazy worker must repeat exactly.
  const lazyJs = sources['rb/js/rb-lazy.js'];
  const pluginBase = (lazyJs.match(/RB_PLUGIN_BASE\s*=\s*'([^']+)'/) || [])[1];
  const pluginPins = Object.fromEntries([...(lazyJs.match(/RB_PLUGIN_INTEGRITY\s*=\s*Object\.freeze\(\{([\s\S]*?)\}\)/) || ['', ''])[1]
    .matchAll(/(\w+):\s*'(sha384-[^']+)'/g)].map(m => [m[1], m[2]]));
  const workerJs = workers['rb/js/rb-lazy-worker.js'];
  const workerBase = (workerJs.match(/PLUGIN_BASE\s*=\s*'([^']+)'/) || [])[1];
  const workerPins = Object.fromEntries([...(workerJs.match(/PLUGIN_INTEGRITY\s*=\s*\{([\s\S]*?)\}/) || ['', ''])[1]
    .matchAll(/(\w+):\s*'(sha384-[^']+)'/g)].map(m => [m[1], m[2]]));
  if (!pluginBase || Object.keys(pluginPins).length < 5) fail('could not read the plugin list from rb-lazy.js');
  if (pluginBase !== workerBase || JSON.stringify(pluginPins) !== JSON.stringify(workerPins)) {
    fail('rb-lazy.js and rb-lazy-worker.js no longer pin the same compression plugins');
  }
  for (const [name, integrity] of Object.entries(pluginPins)) vendored.push({ url: `${pluginBase}libH5Z${name}.so`, integrity });

  // Every h5wasm the scripts fetch must be the one the page's <script> pins.
  const h5wasmTag = vendored.find(v => /\/h5wasm@[^/]+\/dist\/iife\/h5wasm\.js$/.test(v.url));
  if (!h5wasmTag) fail('rb.html no longer loads h5wasm from the CDN');
  for (const [rel, text] of Object.entries(sources)) {
    for (const m of text.matchAll(/https:\/\/cdn\.jsdelivr\.net\/npm\/h5wasm@[^'"`\s]+\/h5wasm(?:\.min)?\.js/g)) {
      if (m[0] !== h5wasmTag.url) fail(`${rel} fetches ${m[0]}, not the page's ${h5wasmTag.url}`);
      if (!text.includes(h5wasmTag.integrity)) fail(`${rel} fetches h5wasm without the page's pin`);
    }
  }

  for (const v of vendored) write(vendorPath(v.url), await pinned(v.url, v.integrity));
  for (const x of EXTRA) write(path.join(HERE, x.to), await pinned(x.url, x.integrity));
  // h5wasm's Node build is ES modules in .js files, as its own package.json
  // declares. Node 22 and later guess that from the syntax; Node 20, which
  // older VS Code runs extensions on, loads them as CommonJS and fails.
  write(path.join(NODE_OUT, 'h5wasm', 'package.json'), '{ "type": "module" }\n');

  // Nothing may name a CDN file that is not here: in the webview it would simply fail.
  // (But the other servers in rb-libs.js, which are asked for a library only when the first
  // has not given it: here the first is the bundled copy.)
  const bundledUrls = vendored.map(v => v.url);
  const elsewhere = /^    others: \[[^\]]*\],$/gm;
  if ((sources['rb/js/rb-libs.js'].match(elsewhere) || []).length !== 4) fail('rb-libs.js no longer lists the other servers of its four libraries as it did');
  for (const [rel, whole] of Object.entries(sources)) {
    const text = rel === 'rb/js/rb-libs.js' ? whole.replace(elsewhere, '') : whole;
    for (const m of text.matchAll(/https:\/\/(?:cdn\.jsdelivr\.net|cdnjs\.cloudflare\.com|cdn\.plot\.ly)\/[^'"`\s)]*/g)) {
      const url = m[0].split(/[?#]/)[0];
      if (!bundledUrls.some(b => b === url || (url.endsWith('/') && b.startsWith(url)))) {
        fail(`${rel} names ${m[0]}, which is not bundled`);
      }
    }
  }

  /* ── the extension's own page files ──────────────────────────────── */

  let commit = 'unknown';
  let dirty = false;
  try {
    commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOT }).toString().trim();
    // Not the other pages' files, which change with work on those; not what
    // this builds (media/, node/) or releases (dist/).
    dirty = execFileSync('git', ['status', '--porcelain', '--', 'rb.html', 'LICENSE', 'rb-vscode', ...bundled], { cwd: ROOT })
      .toString().split('\n').some(line => line.trim() && !/\s(rb-vscode\/(media|node|\.cache|dist)\/)/.test(line));
  } catch (_) { /* not a git checkout */ }
  const built = new Date().toISOString();
  const stamp = `${commit}${dirty ? '+' : ''} ${built.slice(0, 16).replace('T', ' ')}`;

  write(path.join(MEDIA, 'rb-vscode', 'codec.js'), fs.readFileSync(path.join(HERE, 'src', 'codec.js')));
  for (const f of ['early.js', 'late.js', 'rb-vscode.css']) {
    let text = fs.readFileSync(path.join(HERE, 'webview', f), 'utf8');
    // early.js says which build it is, so a page can tell when the extension
    // that served it is an older one, still running from before an update.
    if (f === 'early.js') {
      for (const [key, value] of [['__RB_VSCODE_STAMP__', stamp], ['__RB_VSCODE_BUILT__', built]]) {
        if (!text.includes(key)) fail(`webview/early.js has no ${key} to fill in`);
        text = text.split(key).join(value);
      }
    }
    write(path.join(MEDIA, 'rb-vscode', f), text);
  }
  for (const [rel, text] of Object.entries(generated)) write(path.join(MEDIA, rel), text);
  // The site's own licence is the extension's.
  write(path.join(HERE, 'LICENSE'), read('LICENSE'));
  write(path.join(MEDIA, 'index.html'), page);

  write(path.join(MEDIA, 'build.json'), JSON.stringify({
    stamp,
    commit, dirty, built,
    h5wasmNodeDir: 'node/h5wasm',
    pluginDir: path.relative(HERE, vendorPath(pluginBase)).split(path.sep).join('/'),
    vendored: vendored.map(v => v.url)
  }, null, 2) + '\n');

  const size = dir => fs.readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter(e => e.isFile()).reduce((n, e) => n + fs.statSync(path.join(e.parentPath || e.path, e.name)).size, 0);
  console.log(`built media/ (${(size(MEDIA) / 1048576).toFixed(1)} MB: ${copied.size} page files, `
    + `${Object.keys(workers).length} workers, ${vendored.length} vendored) and node/ `
    + `(${(size(NODE_OUT) / 1048576).toFixed(1)} MB) from ${commit}${dirty ? ' with local changes' : ''}`);
}

main().catch(e => fail(e && e.stack ? e.stack : String(e)));
