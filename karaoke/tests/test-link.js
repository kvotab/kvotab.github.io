#!/usr/bin/env node
/* A song in a link (karaoke/js/karaoke-link.js): what goes into it, that the
   same comes out, and that a link which has lost something on its way is told
   from a whole one. What the page does with a link is in test-ui.py.

       node karaoke/tests/test-link.js

   No network and no browser. The packing is held against Node's own zlib and
   a check worked out here. Every song and line is made up for the test. Exit
   status is 0 when every check passes. */
'use strict';
const zlib = require('zlib');
const M = require('../js/karaoke-model.js');
const L = require('../js/karaoke-link.js');

let checks = 0;
const failures = [];
function check(label, got, want = true) {
  checks++;
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log((ok ? 'ok    ' : 'FAIL  ') + label + (ok ? '' : ': ' + String(JSON.stringify(got)).slice(0, 700) + ' (expected ' + String(JSON.stringify(want)).slice(0, 700) + ')'));
  if (!ok) failures.push(label);
}

const V = 'vLARKS00001';
// the check as it is said to be: FNV-1a, 32 bits, over the bytes that were packed
function fnv(bytes) {
  let h = 2166136261n;
  for (const b of bytes) h = ((h ^ BigInt(b)) * 16777619n) & 0xffffffffn;
  return h.toString(16).padStart(8, '0');
}
const by64 = (bytes) => Buffer.from(bytes).toString('base64url');
const partsOf = (h) => /^v=([\w-]{11})&w=([du])\.([\w-]+)\.([0-9a-f]{8})$/.exec(h);
const inside = (h) => { const p = partsOf(h), raw = Buffer.from(p[3], 'base64url'); return JSON.parse((p[2] === 'd' ? zlib.inflateRawSync(raw) : raw).toString('utf8')); };
// a link made by other means than the page's own
const made = (text, way = 'd', v = V) => { const b = Buffer.isBuffer(text) ? text : Buffer.from(text); return 'v=' + v + '&w=' + way + '.' + by64(way === 'd' ? zlib.deflateRawSync(b) : b) + '.' + fnv(b); };

const verse = ['Up at five and out the door', 'Down the street and on the train', 'Morning comes and morning goes', 'Nobody knows my name'];
const lines = Array.from({ length: 44 }, (_, i) => ({ t: Math.round((10 + i * 4.37) * 100) / 100, text: verse[i % 4] + ' ' + i }));
const own = M.song({ v: V, name: 'Åsas låt', artist: 'Lärkorna “Ö”', title: 'x', by: 'y', shift: -0.3, tempo: 90, dur: 215, lines, alt: { v: 'vKARAOKE001', shift: 1.5 }, useAlt: true, src: { from: 'own' } });

(async () => {
  // ── there and back ───────────────────────────────────────────────────────
  const h = await L.pack(own);
  const got = await L.read('#' + h);
  check('a song with words of one’s own: the lines and their times come out of the link as they went in', JSON.stringify(got.song.lines) === JSON.stringify(own.lines));
  check('and what else is the song’s: its name and performer, how far its words are moved, its pace, and the video without the singer, with the shift of its own',
    [got.v, got.number, got.song.v, got.song.name, got.song.artist, got.song.shift, got.song.tempo, got.song.alt], [V, 0, V, 'Åsas låt', 'Lärkorna “Ö”', -0.3, 90, { v: 'vKARAOKE001', title: '', shift: 1.5 }]);
  check('whoever opens it hears the singer’s video first; and the words are said to be from a link', [got.song.useAlt, got.song.src.from, got.song.orig], [false, 'link', null]);
  check('nothing else of the sender’s goes along: no more than these', Object.keys(inside(h)).sort(), ['a', 'k', 'l', 'n', 's', 'x']);
  check('the link holds only what an address takes as it stands', !!partsOf(h));
  check('forty-four lines are a link of less than a thousand characters', [lines.length, h.length < 1000], [44, true]);
  check('packed as said: deflated, and with the check of its bytes', (() => { const p = partsOf(h), raw = zlib.inflateRawSync(Buffer.from(p[3], 'base64url')); return [p[2], fnv(raw) === p[4], L.checkOf(raw) === p[4]]; })(), ['d', true, true]);
  check('and a link packed by other means is read', (await L.read(made(JSON.stringify({ n: 'Lamplight', l: [[1, 'one'], [null, 'two']] })))).song.lines, [{ t: 1, text: 'one' }, { t: null, text: 'two' }]);

  // ── words that are the database's ────────────────────────────────────────
  const given = M.song({ v: V, name: 'Morning Train', artist: 'The Larks', lines, orig: lines, src: { from: 'lrclib', id: 11, track: 'Morning Train', artist: 'The Larks' } });
  const hd = await L.pack(given);
  check('words as the database gave them are in the link by their number alone', [inside(hd), hd.length < 120], [{ n: 'Morning Train', a: 'The Larks', d: 11 }, true]);
  check('and that is what comes out: a number to ask by, and no words', await L.read(hd).then((x) => [x.number, x.song.lines, x.song.src]), [11, [], null]);
  const word = (sg) => L.pack(sg).then((x) => [!!inside(x).l, !!inside(x).d]);
  check('changed by somebody, they are in the link', await word(M.song(Object.assign({}, given, { lines: lines.map((l, i) => (i ? l : { t: l.t, text: 'Up at noon' })) }))), [true, false]);
  check('and so are words of which nobody knows whether they are as they came', await word(M.song(Object.assign({}, given, { orig: null }))), [true, false]);
  check('so are words with no number to ask by, and words of somebody’s own that have one all the same', await Promise.all([{ from: 'lrclib', id: 0 }, { from: 'own', id: 11 }].map((src) => word(M.song(Object.assign({}, given, { src }))))), [[true, false], [true, false]]);
  check('a line’s words’ own times are not: the lines’ are', await (async () => { const w = [{ t: 1, text: 'a b', w: [0, 0.5], e: 1 }]; return (await L.read(await L.pack(M.song({ v: V, lines: w })))).song.lines; })(), [{ t: 1, text: 'a b' }]);

  // ── little to say ────────────────────────────────────────────────────────
  check('a song with no words, no name and nothing moved', await (async () => { const x = await L.pack(M.song({ v: V })), r = await L.read(x); return [inside(x), r.number, r.song.lines, r.song.name, r.song.tempo, r.song.src]; })(), [{}, 0, [], '', 100, null]);
  check('a song nobody has named goes by its video’s name and channel', await L.pack(M.song({ v: V, title: 'The Larks - Morning Train', by: 'The Larks - Topic' })).then(inside), { n: 'The Larks - Morning Train', a: 'The Larks' });
  check('so little is not made shorter by deflating, and is written as it is', partsOf(await L.pack(M.song({ v: V })))[2], 'u');

  // a browser without the streams
  const Kind = globalThis.CompressionStream;
  delete globalThis.CompressionStream;
  const plain = await L.pack(own);
  globalThis.CompressionStream = Kind;
  check('a browser that cannot deflate writes it as it is, and that is read as well', [partsOf(plain)[2], JSON.stringify((await L.read(plain)).song) === JSON.stringify(got.song)], ['u', true]);
  globalThis.CompressionStream = class { constructor() { throw new TypeError('no such format'); } };
  const odd = await L.pack(own);
  globalThis.CompressionStream = Kind;
  check('so does one that has the streams and not this format', odd === plain);
  const Open = globalThis.DecompressionStream;
  delete globalThis.DecompressionStream;
  const without = [await L.read(h), !!(await L.read(plain)).song, (await L.read(h.replace('w=d', 'w=u'))).broken];
  globalThis.DecompressionStream = class { constructor() { throw new TypeError('no such format'); } };
  const unlike = await L.read(h);
  globalThis.DecompressionStream = Open;
  check('a browser that cannot unpack what another has deflated is too old, and the link is not broken; one written as it is it reads', [without, unlike], [[{ v: V, old: true }, true, true], { v: V, old: true }]);

  // ── addresses ────────────────────────────────────────────────────────────
  check('no video, nothing asked for', await Promise.all(['', '#', null, undefined, '#help', '#v=short', '#v=file-0123456789abcdef', '#w=u.e30.0123abcd', '#v=' + V + 'x'].map((x) => L.read(x))), Array(9).fill(null));
  check('a video alone', await Promise.all(['#v=' + V, 'v=' + V, '#v=' + V + '&t=10'].map((x) => L.read(x))), Array(3).fill({ v: V }));
  const w = h.slice(h.indexOf('&w=') + 1);
  const same = async (x) => { const r = await L.read(x); return !!r && !r.broken && JSON.stringify(r.song) === JSON.stringify(got.song); };
  check('the parts in another order, and others among them', await Promise.all(['#' + w + '&v=' + V, '#x=1&v=' + V + '&' + w + '&y', '#v=' + V + '&' + w + '&w=u.e30.00000000'].map(same)), [true, true, true]);
  check('whatever a message puts after a link is no part of it', await Promise.all(['.', ')', '>', '"', ').', '…', '\n'].map((x) => same('#' + h + x))), Array(7).fill(true));

  // ── not whole ────────────────────────────────────────────────────────────
  const small = await L.pack(M.song({ v: V, name: 'Lamplight', lines: lines.slice(0, 3) }));
  const cut = [];
  for (let n = 0; n < small.length; n++) cut.push(await L.read('#' + small.slice(0, n)));
  const start = ('v=' + V).length, from = ('v=' + V + '&w=').length;
  check('a link cut off anywhere is never a song: before its video’s end no video, then a video alone, and from there on one that is not whole',
    [cut.slice(0, start).every((x) => x === null), cut.slice(start, from).every((x) => x && x.v === V && !x.broken && !x.song), cut.slice(from).every((x) => x && x.broken === true && x.v === V && !x.song)], [true, true, true]);
  // (the last character of what is packed says less than the others: one that differs from it in the rest is the same song)
  const whole = JSON.stringify((await L.read(small)).song);
  let wrong = 0, tried = 0;
  for (let i = from + 2; i < small.length; i++) {
    if (small[i] === '.') continue;
    for (const c of ['A', 'b', '7', '_', small[i] === small[i].toUpperCase() ? small[i].toLowerCase() : small[i].toUpperCase()]) {
      if (c === small[i]) continue;
      tried++;
      const r = await L.read('#' + small.slice(0, i) + c + small.slice(i + 1));
      if (!r || (!r.broken && JSON.stringify(r.song) !== whole)) wrong++;
    }
  }
  check('nor is one with any one character changed another song (' + tried + ' tried)', [tried > 400, wrong], [true, 0]);
  check('nor with one lost, or two changed for each other', await Promise.all([20, 40, 60, 80].flatMap((i) => [small.slice(0, i) + small.slice(i + 1), small.slice(0, i) + small[i + 1] + small[i] + small.slice(i + 2)])
    .filter((x) => x !== small).map((x) => L.read('#' + x).then((r) => r.broken === true))).then((all) => all.every(Boolean)));
  check('a check that is another song’s', (await L.read('#' + small.slice(0, -8) + h.slice(-8))).broken, true);
  check('what holds no song: no JSON, letters that are none, nothing at all, a kind of packing there is not',
    await Promise.all([made('no JSON'), made(Buffer.from([0x22, 0xff, 0x22])), 'v=' + V + '&w=', 'v=' + V + '&w=u..811c9dc5', made('{}').replace('w=d', 'w=z'), made('null')].map((x) => L.read(x).then((r) => r.broken === true))), Array(6).fill(true));

  // ── somebody else's ──────────────────────────────────────────────────────
  check('a link is somebody else’s: whatever is in it becomes a song with every field of the right kind',
    await L.read(made(JSON.stringify({ n: 7, a: ['x'], s: 'far', k: 9999, x: ['not a video', 1], d: '11', l: [[-5, 'a\u0000b'], ['3', 7], 'no line', [1e99, 'late'], [null, 'x'.repeat(999)], {}], e: 1 })))
      .then((r) => [r.number, r.song && [r.song.name, r.song.shift, r.song.tempo, r.song.alt, r.song.lines.map((l) => [l.t, l.text.length])]]),
    [0, ['7', 0, 150, null, [[0, 3], [3, 1], [86400, 4], [null, 300]]]]);
  check('and where something in it can be made neither a text nor a number, it is no song', await Promise.all(['{"n":{"toString":1}}', '{"s":{"valueOf":1,"toString":1}}', '{"l":[[1,{"toString":1}]]}'].map((x) => L.read(made(x)))), Array(3).fill({ v: V, broken: true }));
  check('one that names no object of its own is a song with nothing said of it', await L.read(made('[]')).then((r) => [r.number, r.song.lines, r.song.name]), [0, [], '']);
  check('a number that is none is no number', await Promise.all([-1, 1.5, '11', null, 1e400].map((d) => L.read(made(JSON.stringify({ d }))).then((r) => r.number))), [0, 0, 0, 0, 0]);
  check('words in it go before a number', await L.read(made('{"d":11,"l":[[1,"one"]]}')).then((r) => [r.number, r.song.lines.length]), [0, 1]);
  // a few thousand characters that unpack to a hundred megabytes: left as soon as they are more than a song
  let seen = 0;
  const Whole = globalThis.DecompressionStream;
  globalThis.DecompressionStream = class { constructor(f) { const d = new Whole(f); this.writable = d.writable; this.readable = d.readable.pipeThrough(new TransformStream({ transform(part, c) { seen += part.length; c.enqueue(part); } })); } };
  const bomb = await L.read(made('"' + 'x'.repeat(1e8) + '"'));
  globalThis.DecompressionStream = Whole;
  check('one that unpacks to far more than a song is let go long before its end', [bomb.broken, seen > L.MOST, seen < 5e6], [true, true, true]);
  check('and one too long to begin with is not unpacked at all', (await L.read('v=' + V + '&w=u.' + 'A'.repeat(600000) + '.00000000')).broken, true);
  const long = M.song({ v: V, lines: Array.from({ length: 2000 }, (_, i) => ({ t: i, text: verse[i % 4] + ' ' + i })) });
  check('nor is one that is written as it is, and is longer than any song', (await L.read(made('{"n":"' + 'x'.repeat(450000) + '"}', 'u'))).broken, true);
  // letters with no order in them, which deflating makes little of: more bytes than a call takes arguments
  let seed = 5;
  const letters = () => { let s = ''; for (let i = 0; i < 170; i++) { seed = Math.imul(seed, 1664525) + 1013904223 | 0; s += String.fromCharCode(97 + (seed >>> 8) % 26); } return s; };
  const big = M.song({ v: V, lines: Array.from({ length: 2000 }, (_, i) => ({ t: i, text: letters() })) });
  check('as long a song as there is, of letters in no order, goes through', await L.pack(big).then((x) => L.read(x).then((r) => [x.length > 250000, !!r.song && JSON.stringify(r.song.lines) === JSON.stringify(big.lines)])), [true, true]);
  check('a song of two thousand lines goes through', await L.pack(long).then((x) => L.read(x)).then((r) => JSON.stringify(r.song.lines) === JSON.stringify(long.lines)));

  console.log(`\n${checks - failures.length} of ${checks} checks passed`);
  if (failures.length) {
    console.log('failed:\n  ' + failures.join('\n  '));
    process.exitCode = 1;
  }
})().catch((e) => { console.log('FAIL  the test stopped: ' + (e && e.stack)); process.exitCode = 1; });
