#!/usr/bin/env node
/* The files kept in the browser (pylab-store.mjs) and texts compared (pylab-diff.js), what of them needs no browser, in Node
   (no packages):

   - plan: what a sync does with what is here, what is kept and what the two had in common, for a file and for a folder, in
     every combination of made, changed, deleted and left alone;
   - thin: which versions of a file stay as they age;
   - PL.diff: lines, rows, words and count, on texts by hand and on some thousand made at random.

       node pylab/tests/test-store.js

   (What needs IndexedDB and several tabs is in test-ui-files.py.) Exit status 0 when every check passes. */
'use strict';
const path = require('path');

let n = 0;
const failed = [];
function check(label, got, want = true) {
  n += 1;
  const a = JSON.stringify(got), b = JSON.stringify(want);
  console.log(`${a === b ? 'ok  ' : 'FAIL'}  ${label}${a === b ? '' : `: ${a} (expected ${b})`}`);
  if (a !== b) failed.push(label);
}

async function main() {
  const { plan, thin } = await import(path.join(__dirname, '..', 'js', 'pylab-store.mjs'));

  /* ---- plan ---- */
  const m = (o) => new Map(Object.entries(o).map(([p, t]) => [p, t === 'dir' ? { dir: true, t: 0 } : { dir: false, t }]));
  const did = (b, l, r) => Object.entries(plan(m(b), m(l), m(r))).filter(([, v]) => v.length).map(([k, v]) => `${k} ${v.join(' ')}`).join(', ');
  // a file: b, l, r are its times at the last sync, here and there (null: it is not there)
  const f = (b, l, r) => did(b === null ? {} : { f: b }, l === null ? {} : { f: l }, r === null ? {} : { f: r });
  check('nothing changed: nothing is done', f(1, 1, 1), '');
  check('made here', f(null, 1, null), 'put f');
  check('made there', f(null, null, 1), 'get f');
  check('changed here', f(1, 2, 1), 'put f');
  check('changed there', f(1, 1, 2), 'get f');
  check('put back to an older one here (an archive unpacked)', f(5, 2, 5), 'put f');
  check('deleted here', f(1, null, 1), 'drop f');
  check('deleted there', f(1, 1, null), 'gone f');
  check('deleted on both sides', f(1, null, null), '');
  check('changed on both sides', f(1, 2, 3), 'clash f');
  check('changed on both sides at the same time: whether alike, only a look at them tells', f(1, 2, 2), 'alike f');
  check('made on both sides', f(null, 2, 3), 'clash f');
  check('changed here, deleted there: it stays', f(1, 2, null), 'put f');
  check('deleted here, changed there: it comes back', f(1, null, 2), 'get f');
  check('a file here where a folder is there', did({}, { f: 1 }, { f: 'dir' }), 'clash f');
  const sized = (b, l) => { const x = (e) => new Map([['f', { dir: false, ...e }]]); return plan(x(b), x(l), x({ t: b.t })).put; };
  check('written again within the same millisecond: another size tells it', sized({ t: 1, size: 3 }, { t: 1, size: 4 }), ['f']);
  check('... and one written just before the last sync is sent once more', sized({ t: 1, size: 3, hot: true }, { t: 1, size: 3 }), ['f']);
  check('... and one that another was moved onto, of its time and size', sized({ t: 1, size: 3, ino: 5 }, { t: 1, size: 3, ino: 7 }), ['f']);
  check('... an unchanged one is not', sized({ t: 1, size: 3, ino: 5 }, { t: 1, size: 3, ino: 5 }), []);
  check('a folder made here with files in it: the folder first', plan(m({}), m({ 'a/b/f': 1, a: 'dir', 'a/b': 'dir' }), m({})).put, ['a', 'a/b', 'a/b/f']);
  check('a folder deleted here: what is in it first', plan(m({ a: 'dir', 'a/b': 'dir', 'a/b/f': 1 }), m({}), m({ a: 'dir', 'a/b': 'dir', 'a/b/f': 1 })).drop, ['a/b/f', 'a/b', 'a']);
  check('a folder deleted here while a file was put into it there: the folder stays with that file',
    did({ a: 'dir', 'a/f': 1 }, {}, { a: 'dir', 'a/f': 1, 'a/g': 2 }), 'drop a/f, get a a/g');
  check('a folder deleted there while a file was put into it here: the same',
    did({ a: 'dir', 'a/f': 1 }, { a: 'dir', 'a/f': 1, 'a/g': 2 }, {}), 'put a a/g, gone a/f');
  check('a name that begins like the folder’s is not in it', did({ a: 'dir', ab: 1 }, { ab: 1 }, { a: 'dir', ab: 1 }), 'drop a');

  // every combination of three files with nothing, 1 or 2 as their times: what is there afterwards is the same on both sides
  let bad = 0;
  const times = [undefined, 1, 2, 3];
  for (const b of times) for (const l of times) for (const r of times) {
    const one = (t) => new Map(t === undefined ? [] : [['f', { dir: false, t }]]);
    const p = plan(one(b), one(l), one(r));
    let here = l, there = r;
    if (p.put.length) there = l;
    if (p.get.length) here = r;
    if (p.drop.length) there = undefined;
    if (p.gone.length) here = undefined;
    if (p.clash.length) here = there = Math.max(l, r);
    if (here !== there) bad += 1;
    if (l !== b && l !== undefined && r !== b && r !== undefined && l !== r && !p.clash.length) bad += 1;      // (never one silently over the other)
  }
  check('all 64 combinations end alike on both sides, none over the other silently', bad, 0);

  /* ---- thin ---- */
  const HOUR = 3600e3, DAY = 24 * HOUR, now = 1000 * DAY + 12.5 * HOUR;
  const left = (ages, most) => { const list = ages.map((a, id) => ({ id, until: now - a })); const go = new Set(thin(list, now, most).map((v) => v.id)); return list.filter((v) => !go.has(v.id)).map((v) => v.id); };
  check('all of the last hour stay', left([0, 1000, 2000, 60000, HOUR - 1]), [0, 1, 2, 3, 4]);
  check('then one an hour: the latest of it', left([2 * HOUR, 2 * HOUR + 1000, 2 * HOUR + 2000, 3 * HOUR + 5000]), [0, 3]);
  check('then one a day', left([3 * DAY, 3 * DAY + 1000, 3 * DAY + 2 * HOUR, 4 * DAY + 1000]), [0, 3]);
  check('none older than 60 days', left([61 * DAY, 59 * DAY]), [1]);
  check('and no more than asked for, the latest', left([1, 2, 3, 4, 5], 3), [0, 1, 2]);

  /* ---- texts compared ---- */
  require(path.join(__dirname, '..', 'js', 'pylab-diff.js'));
  const D = globalThis.PL.diff;
  const brief = (a, b) => D.rows(a.split('\n'), b.split('\n')).map((r) => `${{ same: '=', mod: '~', del: '-', add: '+' }[r.k]}${r.i < 0 ? '' : r.i + 1}${r.j < 0 ? '' : `:${r.j + 1}`}`).join(' ');
  check('alike', brief('a\nb', 'a\nb'), '=1:1 =2:2');
  check('a line put in', brief('a\nb', 'a\nx = 1\nb'), '=1:1 +:2 =2:3');
  check('a line taken out', brief('a\nx = 1\nb', 'a\nb'), '=1:1 -2 =3:2');
  check('a line changed', brief('a\ny = x + 1;\nb', 'a\ny = x + 2;\nb'), '=1:1 ~2:2 =3:3');
  check('of two put in for one, the one that is like it is it, changed', brief('plot(x, y)', "z = 3;\nplot(x, y, 'r')"), '+:1 ~1:2');
  check('one line for quite another is changed too', brief('abc', 'xyz'), '~1:1');
  check('a function put in between two holds together', brief('function a\nx = 1;\nend\n\nfunction c\nend', 'function a\nx = 1;\nend\n\nfunction b\ny = 2;\nend\n\nfunction c\nend').replace(/=\S+ ?/g, '').split(' ').filter(Boolean).length, 4);
  check('from nothing', brief('', 'a'), '~1:1');
  check('the words that differ', D.words('for k = 1:3', 'for k = 1:30'), { a: [[10, 11]], b: [[10, 12]] });
  check('words put in', D.words('plot(x, y)', "plot(x, y, 'r')"), { a: [], b: [[9, 14]] });
  check('two changed words with a space between are one', D.words('a = one two + c;', 'a = three four + c;'), { a: [[4, 11]], b: [[4, 14]] });
  check('two lines too unlike are marked whole', D.words('x = 1;', 'plot(a, b, c, d)'), null);
  check('letters of any language', D.words('% höjd på träd', '% höjden på träd'), { a: [[2, 6]], b: [[2, 8]] });
  check('count: stretches, not lines', D.count(D.rows('a\nb\nc\nd\ne'.split('\n'), 'a\nB\nC\nd\nE'.split('\n'))), 2);

  let seed = 11;
  const rnd = (k) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 2147483648 * k); };
  bad = 0;
  for (let t = 0; t < 5000; t += 1) {
    const k = 1 + rnd(8), a = Array.from({ length: rnd(30) }, () => `w${rnd(k)}`), b = Array.from({ length: rnd(30) }, () => `w${rnd(k)}`);
    let pi = -1, pj = -1;
    for (const [i, j] of D.lines(a, b)) { if (a[i] !== b[j] || i <= pi || j <= pj) bad += 1; pi = i; pj = j; }
    const rows = D.rows(a, b);
    if (rows.filter((r) => r.i >= 0).map((r) => r.i).join() !== a.map((_, i) => i).join()) bad += 1;
    if (rows.filter((r) => r.j >= 0).map((r) => r.j).join() !== b.map((_, i) => i).join()) bad += 1;
    if (rows.some((r) => (r.k === 'same' && a[r.i] !== b[r.j]) || (r.k === 'mod' && a[r.i] === b[r.j]))) bad += 1;
  }
  check('5,000 pairs at random: every line once and in order, those paired as alike are', bad, 0);
  const large = Array.from({ length: 20000 }, (_, i) => `line ${i % 700} of ${i}`), other = large.map((s, i) => (i % 97 ? s : `${s}!`));
  other.splice(5000, 100);
  check('20,000 lines with 207 differences', D.count(D.rows(large, other)), 207);
  const noise = (len) => Array.from({ length: len }, () => String(rnd(50)));
  const p = noise(8000), q = noise(8000);
  check('8,000 lines that have nothing to hold on to: shown as replaced, not waited for', D.rows(p, q).length >= 8000);

  console.log(`\n${n - failed.length} of ${n} checks passed`);
  if (failed.length) console.log(`failed:\n  ${failed.join('\n  ')}`);
  process.exitCode = failed.length ? 1 : 0;
}
main();
