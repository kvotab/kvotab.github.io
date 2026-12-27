#!/usr/bin/env node
/*
  The files of tangent.html, in Node: that they are all there and go together.

  Every file the page names is there. Its own scripts and styles have one
  version stamp each, a day, and a file that is another than at the last
  commit has another stamp than there (as far as git is there to tell): the
  copy kept for playing without a connection never asks again for a stamp it
  has. Every script of the folder is loaded, in an order where each finds what
  it needs, and names nothing twice. The worker beside the page and the page's
  part of it (tangent-sw.js, tangent-offline.js) use one cache and one mark,
  and tell the page's own files from the rest. The app that the page can be
  has icons of the sizes it says, the picture that a shared link shows is as
  large as the page says, and kvotab.se/tangent/ leads to the page with the
  same words and picture.

      node tangent/tests/test-files.js
*/
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { check, part, run } = require('./harness.js');
const ROOT = path.resolve(__dirname, '../..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const there = f => fs.existsSync(path.join(ROOT, f));
const page = read('tangent.html');
const own = fs.readdirSync(path.join(ROOT, 'tangent/js')).filter(f => /\.js$/.test(f));
const scripts = Object.fromEntries(own.map(f => [f, read('tangent/js/' + f)]));

// What a text names of the site's files: the file and its stamp.
const namesIn = text => [...text.matchAll(/(?:\.{0,2}\/)?((?:tangent|resources|vendors)\/[\w./-]+?\.(?:js|css|webmanifest|png|svg|woff2)\b)(?:\?v=([\w.]+))?/g)].map(m => ({ file: m[1], stamp: m[2] || '' }));
const loaded = [...page.matchAll(/<script[^>]* src="\.\/([^"?]+)(?:\?[^"]*)?"/g)].map(m => m[1]);
// (the width and the height of a PNG stand in its head)
const sizeOf = f => { const b = fs.readFileSync(path.join(ROOT, f)); return b.toString('latin1', 1, 4) === 'PNG' ? b.readUInt32BE(16) + 'x' + b.readUInt32BE(20) : 'no PNG'; };

part('named', () => {
  const named = [...namesIn(page), ...namesIn(read('tangent/tangent.webmanifest'))];
  check('the page names its files', named.length > 20, true);
  check('... and every one of them is there', [...new Set(named.map(n => n.file).filter(f => !there(f)))], []);
  const links = [...page.matchAll(/(?:src|href)="\.\/((?:tangent|resources)\/[^"?]+)(?:\?[^"]*)?"/g)].map(m => m[1]);
  check('... as are those of its tags', links.filter(f => !there(f)), []);
  check('... and none is empty', links.filter(f => !fs.statSync(path.join(ROOT, f)).size), []);

  const mine = named.filter(n => /^tangent\/(?:js|css)\/|\.webmanifest$/.test(n.file));
  check('its own scripts and styles have a stamp', mine.filter(n => !/^\d{8}[a-z]?$/.test(n.stamp)).map(n => n.file + '?v=' + n.stamp), []);
  const stamps = new Map();
  for (const n of named) if (n.stamp) stamps.set(n.file, (stamps.get(n.file) || new Set()).add(n.stamp));
  check('... one each', [...stamps].filter(([, s]) => s.size > 1).map(([f]) => f), []);

  const git = (...a) => { try { return execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch (e) { return ''; } };
  const before = new Map(namesIn(git('show', 'HEAD:tangent.html')).map(n => [n.file, n.stamp]));
  const other = git('diff', '--name-only', 'HEAD', '--', 'tangent').split('\n').filter(f => stamps.has(f));
  check('a file that is another than at the last commit has a stamp of its own', other.filter(f => stamps.get(f).has(before.get(f))), []);
});

part('scripts', () => {
  check('every script of the folder is loaded', own.filter(f => !loaded.includes('tangent/js/' + f)), []);
  check('... once', loaded.filter((f, i) => loaded.indexOf(f) !== i), []);
  // a script names the modules it uses in full capitals; each is made by a script before it
  const made = new Map(own.map(f => [(/^const (TG\w*) = /m.exec(scripts[f]) || [])[1], f]));
  check('... and each makes one name for the others', [...made.keys()].filter(Boolean).length, own.length);
  const code = text => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/ \/\/ .*$/gm, '');
  const late = [];
  for (const f of own) for (const m of new Set(code(scripts[f]).match(/\bTG_[A-Z]+\b/g) || [])) {
    if (!made.has(m)) late.push(f + ' asks for ' + m);
    else if (made.get(m) !== f && loaded.indexOf('tangent/js/' + made.get(m)) > loaded.indexOf('tangent/js/' + f)) late.push(f + ' before ' + made.get(m));
  }
  check('... which is there when it is asked for', late, []);
  for (const f of own) {
    const seen = new Set(), twice = [];
    for (const line of scripts[f].split('\n')) {
      const m = /^  (?:async )?function (\w+)\(/.exec(line) || /^  (?:const|let|var) (\w+)\b/.exec(line);
      if (!m) continue;
      if (seen.has(m[1])) twice.push(m[1]);
      seen.add(m[1]);
    }
    check(f + ': nothing is named twice', twice, []);
  }
  const ids = [...page.matchAll(/\sid="([\w-]+)"/g)].map(m => m[1]);
  check('no two things of the page have one id', ids.filter((id, k) => ids.indexOf(id) !== k), []);
  const all = Object.values(scripts).join('\n'), given = new Set([...all.matchAll(/\bid="([\w-]+)"|\.id = '([\w-]+)'/g)].map(m => m[1] || m[2]));
  check('... and every one that the scripts ask for is there', [...new Set([...all.matchAll(/byId\('([\w-]+)'\)/g)].map(m => m[1]))].filter(id => !ids.includes(id) && !given.has(id)), []);
  const named = [...page.matchAll(/(?:aria-(?:labelledby|describedby|controls)|\sfor)="([^"]+)"/g)].flatMap(m => m[1].split(/\s+/));
  check('... as is what a thing of the page is named by', named.filter(id => !ids.includes(id)), []);
});

part('worker', () => {
  const O = require(path.join(ROOT, 'tangent/js/tangent-offline.js')), sw = read('tangent-sw.js');
  check('the worker and the page have one cache', (/const CACHE = '([^']+)'/.exec(sw) || [])[1], O.CACHE);
  check('... and one mark for what the page writes itself', sw.includes('x-tangent/keep') && scripts['tangent-offline.js'].includes('x-tangent/keep'), true);
  check('... and it is asked for where it lies', /register\('\.\/tangent-sw\.js', \{ scope: '\.\/tangent' \}\)/.test(scripts['tangent-offline.js']) && there('tangent-sw.js'), true);
  const parts = O.partsOf(page);
  check('the page is read for its own files', loaded.filter(f => !parts.some(p => p.startsWith('./' + f))), []);
  check('... the manifest and the icons too', [/webmanifest\?v=/, /tangent-icon\.svg/, /tangent-icon-180\.png/].filter(re => !parts.some(p => re.test(p))).map(String), []);
  check('... and nothing of another site', parts.filter(p => !p.startsWith('./')), []);
  check('a page is of the version that is open when it has all its stamps', O.sameParts(page, new Set(parts)), true);
  check('... also when the open one has loaded more', O.sameParts(page, new Set([...parts, './resources/js/other.js?v=1'])), true);
  check('... and not when one stamp is another', O.sameParts(page.replace(/tangent\.js\?v=\d+/, 'tangent.js?v=19990101'), new Set(parts)), false);
  check('... nor is a page without any, a sign-in page of a hotspot say', O.sameParts('<title>Welcome</title><a href="./x.html">Sign in</a>', new Set(parts)), false);
});

part('app', () => {
  const app = JSON.parse(read('tangent/tangent.webmanifest'));
  const from = rel => path.posix.normalize(path.posix.join('tangent', rel.replace(/[?#].*$/, '')));
  check('the app\'s icons are there', app.icons.filter(i => !there(from(i.src))).map(i => i.src), []);
  check('... in the sizes it says', app.icons.filter(i => i.type === 'image/png' && sizeOf(from(i.src)) !== i.sizes).map(i => i.src), []);
  check('... one of 192, one of 512 and one that may be cut to any shape', ['192x192', '512x512'].every(s => app.icons.some(i => i.sizes === s)) && app.icons.some(i => /maskable/.test(i.purpose || '')), true);
  check('it opens the page, and is of it alone', [from(app.start_url), 'tangent.html'.startsWith(from(app.scope))], ['tangent.html', true]);
  check('... has a name, words and colours', ['name', 'short_name', 'description', 'theme_color', 'background_color', 'display'].filter(k => !app[k]), []);
  check('... and the page says that it is one', (/<link rel="manifest" href="\.\/tangent\/tangent\.webmanifest\?v=\d+/.test(page)), true);
});

part('shared', () => {
  const metas = text => Object.fromEntries([...text.matchAll(/<meta (?:property|name)="([^"]+)" content="([^"]*)"/g)].map(m => [m[1], m[2]]));
  const m = metas(page), pic = (m['og:image'] || '').replace('https://kvotab.se/', '');
  check('the picture a shared link shows is there', there(pic), true);
  check('... as large as the page says', sizeOf(pic), m['og:image:width'] + 'x' + m['og:image:height']);
  check('... wide enough for a large card, and no larger than a phone will fetch', [m['og:image:width'], m['og:image:height'], m['twitter:card'], fs.statSync(path.join(ROOT, pic)).size < 300e3], ['1200', '630', 'summary_large_image', true]);
  check('... and told in words', (m['og:image:alt'] || '').length > 20, true);
  // kvotab.se/tangent/ is the folder: a page that sends on, and that a program showing a link's picture does not leave
  const door = read('tangent/index.html'), d = metas(door), shown = o => Object.entries(o).filter(([k]) => /^(?:og|twitter):/.test(k));
  check('the short address leads to the page, with what follows it', /location\.replace\('\.\.\/tangent\.html' \+ location\.search \+ location\.hash\)/.test(door) && /<a href="\.\.\/tangent\.html"/.test(door), true);
  check('... is shown with the same words and picture', shown(d), shown(m));
  check('... and is no page of its own to a search', [/noindex/.test(d.robots || ''), /<link rel="canonical" href="https:\/\/kvotab\.se\/tangent\.html">/.test(door)], [true, true]);
});

run(__filename, []);
