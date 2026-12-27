#!/usr/bin/env node
/*
  The files of sudoku.html, in Node: that they are all there and go together.

  Every script and stylesheet the page names is there; each has one version
  stamp, the same wherever it is named (the page, its scripts, the web app
  manifest), so that no browser puts an old file and a new one together, and
  one that is another than at the last commit has another stamp than there (as
  far as git is there to tell). No
  script of its own names two things the same in one place, where the second
  would take the first one's without a word. The app that the page can be
  (sudoku/sudoku.webmanifest) has icons of the sizes it says and opens at
  addresses the page knows, and the picture that a shared link shows is there
  in the size the page says. What the page keeps a choice for, its settings
  offer, and the other way round.

      node sudoku/tests/test-files.js
*/
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const ROOT = path.resolve(__dirname, '../..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const R = require(path.join(ROOT, 'sudoku/js/sudoku-record.js'));

let checks = 0, failures = 0;
function check(label, ok, detail) {
  checks++;
  if (!ok) { failures++; console.log(`FAIL  ${label}${detail !== undefined ? ': ' + detail : ''}`); } else console.log(`ok    ${label}`);
}
const section = (name) => console.log(`\n# ${name}`);
const none = (label, list) => check(label, !list.length, list.slice(0, 10).join('; '));

const page = read('sudoku.html'), css = read('sudoku/css/sudoku.css'), own = fs.readdirSync(path.join(ROOT, 'sudoku/js')).filter((f) => /\.js$/.test(f));
const scripts = Object.fromEntries(own.map((f) => [f, read('sudoku/js/' + f)]));

section('what the page names');
// (what stands in a text of the page's scripts too: './sudoku/js/x.js?v=1', "sudoku/data/x.json?v=1")
function namesIn(text, where) {
  const out = [];
  for (const m of text.matchAll(/(?:\.{0,2}\/)?((?:sudoku|family|cyklar|resources|vendors)\/[\w./-]+?\.(?:json|js|css|webmanifest)\b)(?:\?v=([\w.]+))?/g)) out.push({ where, file: m[1], stamp: m[2] || '' });
  // a worker's own, beside it
  for (const m of text.matchAll(/importScripts\(([^)]*)\)/g)) for (const s of m[1].matchAll(/'\.?\/?([\w.-]+\.js)(?:\?v=([\w.]+))?'/g)) out.push({ where, file: 'sudoku/js/' + s[1], stamp: s[2] || '' });
  return out;
}
const named = [['sudoku.html', page], ['sudoku-sw.js', read('sudoku-sw.js')], ['sudoku.webmanifest', read('sudoku/sudoku.webmanifest')], ...Object.entries(scripts)].flatMap(([where, text]) => namesIn(text, where));
none('every file of them is there', [...new Set(named.filter((n) => !fs.existsSync(path.join(ROOT, n.file))).map((n) => `${n.file} (${n.where})`))]);
const stampsOf = (list) => { const all = new Map(); for (const n of list) if (n.stamp) all.set(n.file, (all.get(n.file) || new Set()).add(n.stamp)); return all; };
const stamps = stampsOf(named);
none('each has one stamp, wherever it is named', [...stamps].filter(([, s]) => s.size > 1).map(([f, s]) => `${f}: ${[...s].join(', ')}`));
none('...a day, and a letter where the day has had one already', named.filter((n) => n.stamp && !/^\d{8}[a-z]?$/.test(n.stamp)).map((n) => `${n.file}: ${n.stamp} (${n.where})`));
none('the page\'s own scripts and styles all have one in it', [...page.matchAll(/(?:src|href)="\.\/((?:sudoku|family)\/[\w./-]+\.(?:js|css|webmanifest))(\?v=\w+)?"/g)].filter((m) => !m[2]).map((m) => m[1]));
const git = (...a) => { try { return execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch (e) { return ''; } };
const before = git('ls-tree', '-r', '--name-only', 'HEAD', 'sudoku.html', 'sudoku-sw.js', 'sudoku/js', 'sudoku/sudoku.webmanifest').split('\n').filter(Boolean);
if (before.length) {
  const then = stampsOf(namesIn(git('show', ...before.map((f) => 'HEAD:' + f))));
  const other = git('diff', '--name-only', 'HEAD', '--', 'sudoku').split('\n').filter((f) => stamps.has(f));
  none(`a file that is another than at the last commit has a stamp of its own (${other.length} are)`, other.filter((f) => [...stamps.get(f)].some((s) => (then.get(f) || new Set()).has(s))));
}
none('every script of the folder is one that is loaded', own.filter((f) => !named.some((n) => n.file === 'sudoku/js/' + f)));
// The tool has a repository of its own too (scripts/tool-repos/build.py), without the site's other pages:
// what is written as a link leads to them on kvotab.se there, and any other way of naming them to nothing.
none('another page of the site is named as a link, and in no other way', Object.entries(scripts).flatMap(([f, text]) => text.split('\n').filter((line) => !/^\s*(?:\/\/|\/?\*)/.test(line))
  .flatMap((line) => [...line.matchAll(/(\bhref="(?:https:\/\/kvotab\.se\/)?)?((?:\.\/)?[\w-]+\.html)\b/g)]).filter((m) => !m[1] && !/sudoku\.html$/.test(m[2])).map((m) => `${f}: ${m[2]}`)));

section('names');
for (const [f, text] of Object.entries(scripts)) {
  const seen = new Map(), twice = [];
  text.split('\n').forEach((line, k) => {
    const m = /^  (?:async )?function (\w+)\(/.exec(line) || /^  (?:const|let|var) (\w+)\b/.exec(line);
    if (!m) return;
    if (seen.has(m[1])) twice.push(`${m[1]} (lines ${seen.get(m[1])} and ${k + 1})`); else seen.set(m[1], k + 1);
  });
  if (twice.length || f === 'sudoku.js') none(`${f}: nothing is named twice (${seen.size} names)`, twice);
}
const ids = [...page.matchAll(/\sid="([\w-]+)"/g)].map((m) => m[1]);
none('no two things of the page have one id', ids.filter((id, k) => ids.indexOf(id) !== k));
const made = new Set([...Object.values(scripts).join('\n').matchAll(/(?:\.id = |button\()'(su-[\w-]+)'/g)].map((m) => m[1]));
none('every id that the script asks for is there', [...new Set([...scripts['sudoku.js'].matchAll(/\$\('([\w-]+)'\)/g)].map((m) => m[1]))].filter((id) => !ids.includes(id) && !made.has(id)));

section('the page as an app, and where it is shown');
// the width and the height of a PNG stand in its head
const sizeOf = (f) => { const b = fs.readFileSync(path.join(ROOT, f)); return b.toString('latin1', 1, 4) === 'PNG' ? `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}` : 'no PNG'; };
const app = JSON.parse(read('sudoku/sudoku.webmanifest')), from = (rel) => path.posix.normalize(path.posix.join('sudoku', rel.replace(/\?.*$/, '')));
none('the app\'s icons are there, in the sizes it says', app.icons.filter((i) => !fs.existsSync(path.join(ROOT, from(i.src))) || (i.type === 'image/png' && sizeOf(from(i.src)) !== i.sizes)).map((i) => i.src));
check('...one of 192 and one of 512 pixels, and one that may be cut to any shape', ['192x192', '512x512'].every((s) => app.icons.some((i) => i.sizes === s)) && app.icons.some((i) => /maskable/.test(i.purpose || '')));
check('it opens this page, and is of it alone', from(app.start_url) === 'sudoku.html' && 'sudoku.html'.startsWith(from(app.scope)));
none('its shortcuts lead to places of the page', app.shortcuts.filter((s) => from(s.url.split('#')[0]) !== 'sudoku.html' || (R.readLink('#' + s.url.split('#')[1]) || {}).kind !== 'place').map((s) => s.url));
const meta = (name) => (new RegExp(`<meta (?:property|name)="${name}" content="([^"]*)"`).exec(page) || [])[1] || '';
const shown = meta('og:image').replace('https://kvotab.se/', '');
check('the picture that a shared link shows is there, as large as the page says', fs.existsSync(path.join(ROOT, shown)) && sizeOf(shown) === `${meta('og:image:width')}x${meta('og:image:height')}`, `${shown} ${meta('og:image:width')}x${meta('og:image:height')}`);
check('...and told in words', meta('og:image:alt').length > 20);
// kvotab.se/sudoku/ is the folder: a page that sends on, and that a program showing a link's picture does not leave
const door = read('sudoku/index.html'), tagsOf = (text) => [...text.matchAll(/<meta (?:property|name)="((?:og|twitter):[^"]+)" content="([^"]*)">/g)].map((m) => m[1] + '=' + m[2]).join('\n');
check('a link to the folder leads to the page, with what follows it', /location\.replace\('\.\.\/sudoku\.html' \+ location\.search \+ location\.hash\)/.test(door) && /<a href="\.\.\/sudoku\.html">/.test(door));
check('...and is shown with the same picture and words', tagsOf(door) === tagsOf(page) && tagsOf(page).split('\n').length > 8, tagsOf(door));
// The first paragraph of the README is all that its repository on GitHub is introduced by (scripts/tool-repos/build.py).
const lead = read('sudoku/README.md').split(/\n\s*\n/)[1];
check('the README begins with a paragraph that says by itself what this is', /^[A-Z][^#]{120,}\.$/.test(lead), lead);

section('the settings');
const offered = new Set([...scripts['sudoku.js'].matchAll(/\bseg\(\w+, [^\n]*?, '(\w+)', \[\[/g)].map((m) => m[1]).concat([...scripts['sudoku.js'].matchAll(/checks\(\w+, t\('\w+'\), (\[\[.*?\]\])\)/g)].flatMap((m) => [...m[1].matchAll(/\['(\w+)', '\w+'\]/g)].map((x) => x[1]))));
none('each setting that is kept can be set', Object.keys(R.DEFAULTS).filter((k) => !offered.has(k)));
none('...and each that can be set is kept (the theme is the whole site\'s)', [...offered].filter((k) => !(k in R.DEFAULTS) && k !== 'theme'));
none('a look has its colours', [...new Set([...scripts['sudoku.js'].matchAll(/lookPicture\('(\w+)'\)/g)].map((m) => m[1]))].filter((l) => !css.includes(`.su-mini[data-board="${l}"]`)));

console.log(`\n${checks - failures}/${checks} checks passed`);
if (failures) process.exitCode = 1;
