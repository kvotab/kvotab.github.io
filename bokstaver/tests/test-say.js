/*
  What is said about a letter: every sentence that the letters and their
  faults can give is one a child can read and do something with.
  Run: node bokstaver/tests/test-say.js [all]    (all: writes them out, to be read)
*/
'use strict';
const assert = require('node:assert');
const H = require('./hand.js');
const J = require('../js/bokstaver-judge.js');
const SAY = require('../js/bokstaver-say.js');
const GL = H.GL, F = { base: 0, unit: 1, left: 0 };
let checks = 0;
const ok = (what, cond, more) => { checks++; if (!cond) assert.fail(what + (more !== undefined ? ': ' + more : '')); };
const is = (what, got, want) => { checks++; assert.strictEqual(got, want, what); };

const rev = r => r.slice().reverse();
const lines = (ch, form = GL.glyph(ch)) => H.plain(form);
const judge = (ink, ch) => J.judge(ink, ch, { frame: F, rivals: GL.SETS[GL.setOf(ch)] });
const said = (ch, ink) => { const e = SAY.explain(judge(ink, ch)); return `${e.head} ${e.text}`.trim(); };

// ── The letters by name ─────────────────────────────────────────────────────
is('a small letter', SAY.called('g'), 'ett g');
is('a capital', SAY.called('G'), 'ett stort G');
is('a figure', SAY.called('4'), 'en fyra');
is('a small letter spoken of', SAY.theOne('å'), 'lilla å');
is('a capital spoken of', SAY.theOne('Ö'), 'stora Ö');
for (const [d, w] of [['0', 'nollan'], ['1', 'ettan'], ['2', 'tvåan'], ['3', 'trean'], ['4', 'fyran'], ['5', 'femman'], ['6', 'sexan'], ['7', 'sjuan'], ['8', 'åttan'], ['9', 'nian']]) is(`the figure ${d}`, SAY.theOne(d), w);

// ── What is said of the usual ways of going wrong ───────────────────────────
const a = lines('a'), o = lines('o'), l = lines('l'), t = lines('t'), i = lines('i'), k = lines('k'), w = lines('w'), ring = lines('å'), big = lines('A'), f = lines('f'), h = lines('h');
is('right', said('a', a), 'Rätt väg!');
is('an o the other way about', said('o', o.map(rev)), 'En annan väg Rundeln ska börja uppe till höger och gå upp åt vänster.');
is('from the bottom and up', said('l', l.map(rev)), `En annan väg ${SAY.explain(judge(l.map(rev), 'l')).text}`);
ok('and it says where to begin', /^En annan väg Du började .*Börja .*upp.* gå neråt\.$/.test(said('l', l.map(rev))), said('l', l.map(rev)));
is('a z from its end', said('z', lines('z').map(rev)), 'En annan väg Du började nere till höger. Börja uppe till vänster och gå åt höger.');
is('an s from its end', said('s', lines('s').map(rev)), 'En annan väg Du började nere till vänster. Börja uppe till höger och gå upp åt vänster.');
is('the dot first', said('i', rev(i)), 'Rätt väg! Pricken kommer sist.');
is('no dot', said('i', i.slice(0, 1)), 'Nästan klar Pricken saknas.');
is('no ring', said('å', ring.slice(0, 1)), 'Nästan klar Ringen saknas.');
is('one dot of two', said('ö', lines('ö').slice(0, 2)), 'Nästan klar En prick saknas.');
is('neither of them', said('ö', lines('ö').slice(0, 1)), 'Nästan klar Prickarna saknas.');
is('no crossbar', said('t', t.slice(0, 1)), 'Prova igen Tvärstrecket saknas.');
is('the crossbar from the right', said('f', [f[0], rev(f[1])]), 'Rätt väg! Dra tvärstrecket från vänster till höger.');
is('the arm before the stem', said('k', [k[1], k[0]]), 'En annan väg Ta stapeln först och armen sedan.');
is('two legs share their word', said('A', [big[1], big[0], big[2]]), 'En annan väg Ta det vänstra benet först och det högra sedan.');
{ const m = w[0], p = GL.glyph('w').strokes[0].parts[1]; is('two slants share theirs', said('w', [m.slice(0, p.to + 1), m.slice(p.to)]), 'Rätt väg! Lyft inte pennan mellan det andra och det tredje snedstrecket. Det är ett enda drag.'); }
{ const p = GL.glyph('h').strokes[0].parts[1]; is('a stem and a bow are named both', said('h', [h[0].slice(0, p.to + 1), h[0].slice(p.to)]), 'Rätt väg! Lyft inte pennan mellan stapeln och bågen. Det är ett enda drag.'); }
{ const r = ring[1], n = r.length >> 1; is('a ring in two halves', said('å', [ring[0], r.slice(0, n + 1), r.slice(n)]), 'Nästan klar Rita ringen i ett enda drag.'); }

// ── Every fault there can be, in every letter and every way of making it ────
const seen = new Map();
const put = (text, by) => { if (!seen.has(text)) seen.set(text, by); };
for (const set of ['small', 'big', 'figure']) for (const ch of GL.SETS[set]) {
  const g = GL.glyph(ch);
  ok(`${ch} has something to think of`, g.tip && g.tip.length > 5);
  put(g.tip, `tip ${ch}`);
  ok(`${ch} has words for its movements`, /^[a-zåäö]+(,? [a-zåäö]+)*( – [a-zåäö]+(,? [a-zåäö]+)*)*$/.test(SAY.rhythm(g)), SAY.rhythm(g));
  for (const form of [g, ...g.also]) {
    const runs = lines(ch, form), ways = [runs, runs.map(rev), rev(runs)];
    runs.forEach((r, n) => {
      const put2 = (...rs) => ways.push([...runs.slice(0, n), ...rs, ...runs.slice(n + 1)]);
      put2(rev(r)); put2();
      if (r.length > 8) { put2(r.slice(0, (r.length >> 1) + 1), r.slice(r.length >> 1)); for (const p of form.strokes[n].parts.slice(1)) put2(r.slice(0, p.from + 1), r.slice(p.from)); }
    });
    for (const ink of ways) {
      if (!ink.length) continue;
      const v = judge(ink, ch), e = SAY.explain(v);
      ok(`${ch}: a head that goes with how it went`, { right: ['Rätt väg!'], almost: ['Rätt väg!', 'Nästan klar'], other: ['En annan väg'], none: ['Prova igen', 'Nästan klar'] }[v.way].includes(e.head), v.way + ' ' + e.head);
      ok(`${ch}: something to do about it`, v.way === 'right' ? e.text === '' : e.text.length > 8, v.way + ' ' + e.text);
      if (v.way === 'other') ok(`${ch}: and why`, e.why.length > 20, e.text);
      if (e.show && e.show !== 'start') { const p = g.strokes[e.show.stroke] && g.strokes[e.show.stroke].parts[e.show.part]; ok(`${ch}: what is shown is a part of the letter that is taught, the one that is spoken of`, p && (e.text.toLowerCase().includes(p.name) || e.text.includes('samma väg') || e.text.includes(p.name.split(' ').slice(0, -1).join(' '))), JSON.stringify(e.show) + ' ' + (p && p.name) + ': ' + e.text); }
      if (e.text) put(e.text, ch);
    }
  }
}
for (const s of ['low', 'high', 'tail', 'small', 'tall', 'wide', 'narrow', 'leanright', 'leanleft', 'open', 'shape']) for (const ch of 'agkÅ4') put(SAY.tip({ list: [{ kind: s }] }, ch), `neat ${s} ${ch}`);
is('nothing to improve, nothing said', SAY.tip({ list: [] }, 'a'), '');

for (const [text, by] of seen) {
  ok(`"${text}" begins with a capital and ends with a full stop (${by})`, /^[A-ZÅÄÖ].*[.!]$/.test(text));
  ok(`"${text}" has nothing left out (${by})`, !/undefined|null|NaN|\[object|\{|\}|  /.test(text));
  ok(`"${text}" is short enough to be read by somebody who holds a pen (${by})`, text.length <= 96, text.length);
  ok(`"${text}" blames nobody (${by})`, !/\b(fel|slarv|dålig|slarvig|måste)/i.test(text));
}
if (process.argv[2] === 'all') for (const [text, by] of seen) console.log(by.padEnd(16) + text);
console.log(`${checks} checks: ${seen.size} different sentences, and all of them say what to do`);
