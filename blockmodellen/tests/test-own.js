/* The pupil's own models of blockmodellen.html, in Node:

     node blockmodellen/tests/test-own.js

   What a model says about its question mark is tried three ways: every
   problem of the page is drawn as a pupil's own model, which must say the
   problem's answer; models made at random, whose pieces are known, must
   say what those pieces add up to, and say "not enough" exactly where a
   second reckoning (ranks, in plain floating point) finds the same; and
   the cases a pupil runs into are written out by hand. Then the changes,
   the links, and what is kept. */
'use strict';

const P = require('../js/blockmodellen-problems.js');
const O = require('../js/blockmodellen-own.js');
const D = require('../js/blockmodellen-draw.js');

let checks = 0;
const failures = [];
function check(label, got, want) {
  checks++;
  const ok = want === undefined ? !!got : JSON.stringify(got) === JSON.stringify(want);
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : `: ${JSON.stringify(got)}${want === undefined ? '' : ` (expected ${JSON.stringify(want)})`}`}`);
  if (!ok) failures.push(label);
}
function every(label, items, fn) {
  checks++;
  for (const it of items) {
    const why = fn(it);
    if (why) { failures.push(label); console.log(`FAIL  ${label}: ${why}`); return; }
  }
  console.log(`ok    ${label} (${items.length})`);
}
const SEEDS = Number(process.env.BM_SEEDS || 60);
const NBSP = String.fromCharCode(160);

/* ── The page's problems, drawn as own models ───────────────────────── */

/* A problem's model as a pupil would draw it on the board. */
function asOwn(p) {
  const tops = p.rows.filter(r => !r.under);
  const bitsOf = r => r.pieces.filter(pc => pc.k === 'bit').length;
  const marked = r => p.groups.filter(g => g.row === r.key && g.mark).reduce((n, g) => n + g.pieces.length, 0);
  const link = p.groups.find(g => g.link);
  const under = p.rows.find(r => r.under);
  const own = {
    title: '',
    rows: tops.map(r => ({
      name: r.label, bits: bitsOf(r), x: r.pieces.length - bitsOf(r),
      mark: under && r.key === under.under.row ? under.under.from : marked(r),
      names: r.pieces.filter(pc => pc.k === 'del').map((pc, i) => pc.same || pc.name || `${r.key}${i}`),
    })),
    rest: under ? { name: under.label, bits: under.pieces.length, mark: marked(under) } : null,
    values: {},
  };
  const keyOf = r => (r.under ? 'R' : O.KEYS[tops.indexOf(r)]);
  const place = slot => {
    if (slot === 'T') return 'T';
    const sp = P.slotPieces(p, slot), r = sp.row, k = keyOf(r), nb = bitsOf(r);
    if (r.pieces.slice(0, nb).some(pc => pc.k !== 'bit')) throw new Error('a bit after another piece');
    const row = r.under ? own.rest : own.rows[tops.indexOf(r)];
    const total = r.pieces.length;
    if (!sp.pieces) return total === 1 ? k : `${k}.b`;
    if (sp.pieces.length === total) return k;
    if (sp.pieces.length === 1) return sp.pieces[0] < nb ? `${k}.b` : `${k}.x${sp.pieces[0] - nb}`;
    const other = tops.length === 2 && !r.under ? tops[1 - tops.indexOf(r)] : null;
    if (other && !row.mark && sp.pieces[0] === other.pieces.length && sp.pieces.length === total - sp.pieces[0]) return `${k}:d`;
    if (link && r.key === link.row && sp.pieces.length === link.pieces.length && sp.pieces.every(i => link.pieces.includes(i))) return 'R';
    if (sp.pieces.some(i => i >= nb)) return null;
    if (sp.pieces.length === row.mark) return `${k}:m`;
    if (sp.pieces.length === nb - row.mark) return `${k}:u`;
    return null;
  };
  for (const f of p.facts) { const at = place(f.slot); if (!at) return { why: `no place for ${f.slot}` }; own.values[at] = f.v; }
  const q = place(p.ask.slot);
  if (!q) return { why: `no place for the question ${p.ask.slot}` };
  own.values[q] = '?';
  return { own, q };
}

const drawn = [];
for (const t of P.TEMPLATES) for (let s = 1; s <= SEEDS; s++) {
  const p = P.make(t.id, s * 104729, null);
  drawn.push(Object.assign({ p, tag: `${t.id} seed ${p.seed}` }, asOwn(p)));
}
every('every problem can be drawn as an own model', drawn, m => m.why && `${m.tag}: ${m.why}`);
every('and nothing of it is lost when it is cleaned: its blocks, its numbers, its question mark', drawn.filter(m => m.own), m => {
  const c = O.clean(m.own);
  if (!c) return `${m.tag}: refused`;
  if (JSON.stringify(Object.entries(c.values).sort()) !== JSON.stringify(Object.entries(m.own.values).sort())) return `${m.tag}: ${JSON.stringify(m.own.values)} became ${JSON.stringify(c.values)}`;
  if (JSON.stringify(c.rows.map(r => [r.bits, r.x, r.mark])) !== JSON.stringify(m.own.rows.map(r => [r.bits, r.x, r.mark]))) return `${m.tag}: rows`;
  return !!c.rest !== !!m.own.rest && `${m.tag}: the extra block`;
});
const clean = drawn.filter(m => m.own).map(m => Object.assign(m, { c: O.clean(m.own) }));
every('the model of every problem says the problem\'s answer', clean, m => {
  const s = O.solve(m.c);
  if (s.state !== 'solved') return `${m.tag}: ${JSON.stringify(s)} ${JSON.stringify(m.c)}`;
  return s.answers[0].value !== m.p.answer.v && `${m.tag}: ${s.answers[0].value}, not ${m.p.answer.v}`;
});
every('the right answer is right, one more is not', clean, m => {
  if (O.check(m.c, m.p.answer.v).state !== 'right') return `${m.tag}: right answer`;
  return O.check(m.c, m.p.answer.v + 1).state !== 'wrong' && `${m.tag}: wrong answer`;
});
every('beside its problem the model is right', clean, m => O.against(m.c, m.p).state !== 'right' && `${m.tag}: ${JSON.stringify(O.against(m.c, m.p))}`);
every('with a number left out it is no longer enough, and the page says which is missing', clean, m => {
  for (const f of m.p.facts) {
    const o = O.copy(m.c);
    const k = Object.keys(o.values).find(x => o.values[x] === f.v);
    delete o.values[k];
    const a = O.against(o, m.p);
    if (a.state !== 'missing' || !a.missing.includes(f.v)) return `${m.tag} without ${f.v} at ${k}: ${JSON.stringify(a)}`;
  }
  return null;
});
every('without its question mark, the page asks for one', clean, m => {
  const o = O.copy(m.c);
  delete o.values[m.q];
  return O.against(o, m.p).state !== 'noask' && `${m.tag}: ${JSON.stringify(O.against(o, m.p))}`;
});
every('the question mark moved to a place that is something else gives another answer, or none', clean, m => {
  for (const k of O.places(m.c)) {
    if (m.c.values[k] !== undefined) continue;
    const o = O.copy(m.c);
    delete o.values[m.q];
    o.values[k] = '?';
    const s = O.solve(o), a = O.against(o, m.p);
    if (s.state !== 'solved') { if (a.state === 'right') return `${m.tag} at ${k}: right from ${s.state}`; continue; }
    if ((s.answers[0].value === m.p.answer.v) !== (a.state === 'right')) return `${m.tag} at ${k}: ${s.answers[0].value} is ${a.state}`;
  }
  return null;
});

/* What a model looks like, without its names and numbers: of each block
   whether it has one bit or several, how many other pieces, whether some of
   it is marked; and whether there is an extra block. */
const look = own => JSON.stringify([own.rows.map(rw => [Math.min(rw.bits, 2), rw.x, rw.mark > 0].join()).sort(), !!own.rest]);
const looks = Object.fromEntries(P.TYPES.map(t => [t.id, new Set(clean.filter(m => m.p.type === t.id).map(m => look(m.c)))]));
every('what a kind begins with looks as a problem of that kind does', P.TYPES, t => !looks[t.id].has(look(O.start(t.id))) && `${t.id}: ${JSON.stringify(O.start(t.id))}`);
every('"which model fits": no kind that looks as the problem does is among the wrong ones', P.TYPES.flatMap(t => Array.from({ length: 60 }, (_, i) => [t.id, i + 1])), ([type, seed]) => {
  const like = P.modelChoices(P.rng(seed), type).filter(id => id !== type && looks[type].has(look(O.start(id))));
  return like.length > 0 && `${like} beside a problem of the kind ${type}`;
});

/* ── Models made at random ──────────────────────────────────────────── */

const r = P.rng(20261222);
/* The size of every piece, and what each place then comes to. */
function sizes(own, z) {
  const row = (k, rw) => rw.bits * (k === 'R' ? z.v : z.u) + Array.from({ length: rw.x || 0 }, (_, j) => z[`${k}.x${j}`]).reduce((a, b) => a + b, 0);
  return place => {
    if (place === 'T') return own.rows.reduce((s, rw, i) => s + row(O.KEYS[i], rw), 0);
    const k = place[0], rw = O.rowAt(own, k), unit = k === 'R' ? z.v : z.u;
    if (place.length === 1) return row(k, rw);
    if (place.endsWith('.b')) return unit;
    if (place.endsWith(':m')) return rw.mark * unit;
    if (place.endsWith(':u')) return (rw.bits - rw.mark) * unit;
    if (place.endsWith(':d')) return Math.abs(row('A', own.rows[0]) - row('B', own.rows[1]));
    return z[place];
  };
}
/* The rank of a matrix, by plain elimination. */
function rank(rows) {
  const m = rows.map(x => x.slice());
  let at = 0;
  for (let c = 0; c < (m[0] || []).length; c++) {
    let p = -1, best = 1e-9;
    for (let i = at; i < m.length; i++) if (Math.abs(m[i][c]) > best) { best = Math.abs(m[i][c]); p = i; }
    if (p < 0) continue;
    [m[at], m[p]] = [m[p], m[at]];
    for (let i = at + 1; i < m.length; i++) { const f = m[i][c] / m[at][c]; for (let j = c; j < m[i].length; j++) m[i][j] -= f * m[at][j]; }
    at++;
  }
  return at;
}
const random = [];
for (let n = 0; n < 4000; n++) {
  const rows = Array.from({ length: r.int(1, 4) }, () => { const x = r.pick([0, 0, 1, 1, 2, 3, 4]); const bits = r.int(x ? 0 : 1, 12); return { name: '', bits, x, mark: r.int(0, bits), names: [] }; });
  const own = O.clean({ rows, rest: rows.length === 1 && r.chance(0.6) ? { bits: r.int(2, 12), mark: r.int(0, 12) } : null });
  const z = {};
  const free = own.rows[0].bits - own.rows[0].mark;
  // with an extra block, a bit is a number of its parts times the parts, so that both are whole
  z.v = r.int(1, 30);
  z.u = own.rest ? z.v * own.rest.bits : r.int(1, 60);
  if (own.rest) z.v *= free;
  own.rows.forEach((rw, i) => { for (let j = 0; j < rw.x; j++) z[`${O.KEYS[i]}.x${j}`] = r.int(1, 90); });
  const at = sizes(own, z);
  const ps = r.shuffle(O.places(own));
  const q = ps[0];
  own.values[q] = '?';
  for (const k of ps.slice(1, 1 + r.int(0, Math.min(6, ps.length - 1)))) own.values[k] = at(k);
  random.push({ own, z, at, q, tag: JSON.stringify(own) });
}
/* The same places as rows of numbers: how a place grows with each size. */
function rowOfPlace(m, place) {
  const names = Object.keys(m.z);
  if (place.endsWith(':d')) {
    const a = rowOfPlace(m, 'A'), b = rowOfPlace(m, 'B');
    return a.map((v, i) => (place[0] === 'A' ? v - b[i] : b[i] - v));
  }
  const base = Object.fromEntries(names.map(k => [k, 0]));
  return names.map(k => sizes(m.own, Object.assign({}, base, { [k]: 1 }))(place));
}
let solvedN = 0, openN = 0;
every('a model made at random says what its pieces add up to, or says that it is not enough where it is not', random, m => {
  const s = O.solve(m.own);
  const nums = Object.keys(m.own.values).filter(k => k !== m.q);
  const known = nums.map(k => rowOfPlace(m, k));
  if (m.own.rest) { const names = Object.keys(m.z); known.push(names.map(k => (k === 'v' ? m.own.rest.bits : k === 'u' ? m.own.rows[0].mark - m.own.rows[0].bits : 0))); }
  const enough = known.length > 0 && rank([...known, rowOfPlace(m, m.q)]) === rank(known);
  if (enough) {
    solvedN++;
    if (s.state !== 'solved') return `${m.tag}: ${s.state}, and it is enough`;
    return s.answers[0].value !== m.at(m.q) && `${m.tag}: ${s.answers[0].value}, not ${m.at(m.q)}`;
  }
  openN++;
  return s.state !== 'open' && `${m.tag}: ${JSON.stringify(s)}, and it is not enough`;
});
check('(both kinds were among them)', solvedN > 500 && openN > 500);
every('a number changed where the others settle it is said to clash, and is among the suspects', random.filter(m => {
  const s = O.solve(m.own);
  return s.state === 'solved';
}).slice(0, 900), m => {
  const own = O.copy(m.own);
  own.values[m.q] = m.at(m.q) + 1;
  const s = O.solve(own);
  if (s.state !== 'clash' && s.state !== 'below') return `${m.tag} with ${own.values[m.q]} at ${m.q}: ${s.state}`;
  return !s.suspects.includes(m.q) && `${m.tag}: ${JSON.stringify(s)}`;
});
every('a model of the page\'s can be drawn, and a tap on each of its places finds the place again', random.slice(0, 1500), m => {
  for (const place of O.places(m.own)) {
    const slot = O.slotOf(m.own, place);
    if (O.placeOf(m.own, slot) !== place) return `${m.tag}: ${place} is drawn at ${slot}, which is ${O.placeOf(m.own, slot)}`;
    if (/undefined|NaN/.test(O.noun(m.own, place))) return `${m.tag}: ${place} is "${O.noun(m.own, place)}"`;
  }
  const v = O.view(m.own, { targets: true });
  const L = D.layout(v, 700);
  return !(L.H > 0 && Number.isFinite(L.H)) && `${m.tag}: ${L.H}`;
});

/* ── The model in words, for a screen reader ─────────────────────────── */

const said = (id, seed, answered) => D.describe(P.doneModel(P.make(id, seed, null), answered));
/* Every number of the model and every question mark is said, as often as it stands there. */
function unsaid(m, text) {
  const want = Object.values(m.values).map(String).sort(), got = [];
  text.replace(/(?:som är|en är|är|Tillsammans:) (\d[\d\s]*\d|\d)(?=[.,]| och|$)|(frågetecken)/g, (_, n, q) => { got.push(n || '?'); return ''; });
  return JSON.stringify(got.sort()) === JSON.stringify(want) ? null : `${JSON.stringify(want)} in "${text}"`;
}
every('each number that stands in a model is said, and so is the question mark, whatever it stands in', P.TEMPLATES.flatMap(t => Array.from({ length: 12 }, (_, i) => [t.id, i + 1])), ([id, seed]) => {
  const p = P.make(id, seed, null);
  for (const answered of [false, true]) { const m = P.doneModel(p, answered), why = unsaid(m, D.describe(m)); if (why) return `${id} ${seed}: ${why}`; }
  return null;
});
every('the same on the board', clean, m => { const v = O.view(m.c), why = unsaid(v, D.describe(v)); return why && `${m.tag}: ${why}`; });
every('and no word is missing or doubled', P.TEMPLATES.flatMap(t => [1, 2, 3, 4].map(s => [t.id, s])), ([id, seed]) => {
  const t = said(id, seed, false);
  return /undefined|null|NaN|\s\s|,,|\.\.|: \.|:$/.test(t) && `${id}: ${t}`;
});
const pieces = (bits, ...dels) => [...Array.from({ length: bits }, () => ({ k: 'bit', w: 1 })), ...dels.map(name => ({ k: 'del', w: 0.5, name }))];
const inWords = (rows, values, groups) => D.describe({ rows, values: values || {}, groups: groups || [] });
check('a block with nothing in it yet', inWords([{ key: 'A', label: 'Ella', pieces: pieces(1) }]), 'Ella: 1 bit');
check('two blocks, a number inside a piece and the question mark at the end', inWords([{ key: 'A', label: 'Ella', pieces: pieces(1) }, { key: 'B', label: 'Moa', pieces: pieces(3, '') }], { A: '58', 'B.3': '17', B: '?' }),
  'Ella: 1 bit som är 58. Moa: 3 lika stora bitar och en annan bit som är 17. Hela blocket med frågetecken');
check('numbers in several of the bits, and all together', inWords([{ key: 'A', label: 'Ella', pieces: pieces(3) }, { key: 'B', label: 'Moa', pieces: pieces(1) }], { 'A.0': '12', 'A.2': '?', T: '48' }),
  'Ella: 3 lika stora bitar där en är 12 och en har frågetecken. Moa: 1 bit. Tillsammans: 48');
check('parts that have names, and parts that have none', [inWords([{ key: 'A', label: 'Sidor', pieces: pieces(0, 'lördag', 'söndag') }], { 'A.0': '128', A: '?' }), inWords([{ key: 'A', label: '', pieces: pieces(0, '', '') }], { 'A.1': '9' }), inWords([{ key: 'A', label: '', pieces: pieces(2, '', '') }])],
  ['Sidor: lördag som är 128 och söndag. Hela blocket med frågetecken', 'Blocket: en del som är 9 och en del', 'Blocket: 2 lika stora bitar och 2 andra bitar']);
check('runs with a name, and marked ones without', [inWords([{ key: 'A', label: 'Ella', pieces: pieces(5) }], { 'A:x': '45' }, [{ id: 'A:x', row: 'A', pieces: [0, 1, 2], label: 'skridskor', mark: true }]), inWords([{ key: 'A', label: 'Ella', pieces: pieces(5) }], { 'A:u': '?' }, [{ id: 'A:m', row: 'A', pieces: [0, 1, 2], mark: true }, { id: 'A:u', row: 'A', pieces: [3, 4] }])],
  ['Ella: 5 lika stora bitar. Skridskor: 3 bitar som är 45', 'Ella: 5 lika stora bitar. 3 markerade bitar. 2 omarkerade bitar med frågetecken']);
check('bits being marked, one after the other', inWords([{ key: 'A', label: 'Ella', pieces: pieces(5).map((p, i) => Object.assign({ marked: i < 2 }, p)) }]), 'Ella: 5 lika stora bitar. 2 bitar är markerade');
check('a block under a part of another', inWords([{ key: 'A', label: 'Ella', pieces: pieces(3) }, { key: 'R', label: 'Resten', under: { row: 'A', from: 1, to: 2 }, pieces: pieces(4) }], { 'R.0': '5', R: '20' }, [{ id: 'A:rest', row: 'A', pieces: [1, 2], link: 'R' }]),
  'Ella: 3 lika stora bitar. Resten, extrablock under 2 lika stora bitar: 4 lika stora delar där en är 5. Hela extrablocket är 20');

/* ── What a pupil runs into ─────────────────────────────────────────── */

const model = (rows, values, rest) => O.clean({ rows, values, rest });
const two = (values, more) => model([{ name: 'Moa', bits: 1 }, Object.assign({ name: 'Ella', bits: 3 }, more)], values);
check('nothing written', O.solve(O.blank()).state, 'empty');
check('numbers, and no question mark', O.solve(two({ T: 48 })).state, 'noask');
check('a question mark, and no numbers', O.solve(two({ B: '?' })).state, 'open');
check('48 together, three times as many: 36', O.solve(two({ T: 48, B: '?' })).answers.map(a => [a.place, a.value]), [['B', 36]]);
check('two question marks, both answered', O.solve(two({ T: 48, A: '?', B: '?' })).answers.map(a => a.value), [12, 36]);
const both = two({ T: 48, A: '?', B: '?' });
check('and an answer says which of them it is', [O.check(both, 12).places, O.check(both, 36).places, O.check(both, 13).places], [['A'], ['B'], []]);
check('numbers that do not agree, and which ones to look at', O.solve(two({ T: 48, 'B.b': 13, B: '?' })), { state: 'clash', suspects: ['T', 'B.b'] });
check('a third number that is the odd one out is the one to look at', O.solve(two({ T: 48, A: 12, B: 35 })).suspects, ['B']);
const less = model([{ name: 'A', bits: 1, x: 1 }, { name: 'B', bits: 1 }], { A: 40, B: 52, 'A.x0': '?' });
check('a piece that would be less than nothing', O.solve(less), { state: 'below', suspects: ['A', 'B'] });
check('a piece of nothing is none either', O.solve(model([{ bits: 1, x: 1 }, { bits: 1 }], { A: 40, B: 40, 'A.x0': '?' })).state, 'below');
const bought = names => model([{ name: 'A', bits: 2, x: 1, names: [names[0]] }, { name: 'B', bits: 1, x: 1, names: [names[1]] }], { A: 90, B: 50, 'A.x0': '?' });
check('two other pieces are two sizes: not enough', O.solve(bought(['', ''])).state, 'open');
check('unless they have one name: what both bought', O.solve(bought(['bok', 'Bok'])).answers.map(a => a.value), [10]);
const left = model([{ name: 'A', bits: 0, x: 2, names: ['bok', 'kvar'] }, { name: 'B', bits: 0, x: 2, names: ['spel', 'kvar'] }], { A: 100, 'A.x0': 60, B: 100, 'B.x0': 30, 'A.x1': '?' });
check('one name for two sizes is no clash where the numbers settle them', [O.solve(left).state, O.solve(left).answers[0].value], ['solved', 40]);
const thirds = model([{ bits: 3 }], { A: 100, 'A.b': '?' });
check('an answer without an end is right as it is rounded, and only so', [O.check(thirds, 33.3), O.check(thirds, 33.33).near, O.check(thirds, 33).state, O.check(thirds, 33.4).state], [{ state: 'right', places: ['A.b'], near: true }, true, 'wrong', 'wrong']);
check('decimals are exact', [O.solve(model([{ bits: 3 }], { 'A.b': 0.1, A: '?' })).answers[0].value, O.check(model([{ bits: 3 }], { 'A.b': 0.1, A: '?' }), 0.3).near], [0.3, false]);
const rest = model([{ name: 'Elever', bits: 3, mark: 1 }], { 'R:m': 12, A: '?' }, { bits: 5, mark: 3 });
check('an extra block: three fifths of the rest are 12, so all are 30', O.solve(rest).answers[0].value, 30);

const mix = P.make('gg-tills', 77, null);
const facts = mix.facts.map(f => f.v);
check('beside a problem: nothing drawn, every number is missing', O.against(O.blank(), mix), { state: 'missing', missing: facts, noask: true });
check('a number the text has twice is to be there twice', [{ A: 5 }, { A: 5, B: 5 }].map(v => O.against(model([{ bits: 1 }, { bits: 1 }], v), { facts: [{ v: 5 }, { v: 5 }], answer: { v: 10 } })), [{ state: 'missing', missing: [5], noask: true }, { state: 'noask' }]);
check('beside a problem: a model of something else is not right', (() => { const o = O.clean({ rows: [{ bits: 0, x: 2 }], values: { A: '?', 'A.x0': facts[0], 'A.x1': 7 } }); return O.against(o, mix).state; })(), facts.length > 1 ? 'missing' : 'other');

/* ── Numbers and names ──────────────────────────────────────────────── */

check('numbers as they are typed', ['36', '1 200', '7,5', '36 kr', '0', '-4', '', 'tolv', '1/2', '12345678901'].map(O.number), [36, 1200, 7.5, 36, 0, null, null, null, null, null]);
check('and as they are written', [36, 1200, 7.5, 1200.25, '?', null].map(O.show), ['36', `1${NBSP}200`, '7,5', `1${NBSP}200,25`, '?', '']);
check('what the places are called', ['A', 'B', 'B.b', 'T'].map(k => O.noun(two({}), k)), ['hela blocket för Moa', 'hela blocket för Ella', 'en av de lika stora bitarna för Ella', 'båda blocken tillsammans']);
check('and in a block alone, without names', (() => { const o = model([{ bits: 3, mark: 2, x: 1 }], {}); return ['A', 'A.b', 'A.x0', 'A:m'].map(k => O.noun(o, k)); })(), ['hela blocket', 'en av de lika stora bitarna', 'biten med egen storlek', 'de markerade bitarna']);
check('one marked bit, or one that is not, is a place already: together they are none', [1, 2, 3, 0].map(mark => O.places(model([{ bits: 4, mark }]))), [['A', 'A.b', 'A:u'], ['A', 'A.b', 'A:m', 'A:u'], ['A', 'A.b', 'A:m'], ['A', 'A.b']]);
check('what sticks out of the longer of two blocks is a place, where it is more than one piece', [two({}), two({}, { bits: 2 }), two({}, { bits: 1, x: 2 }), two({}, { mark: 1 })].map(o => O.places(o).filter(k => k.endsWith(':d'))), [['B:d'], [], ['B:d'], []]);
check('three times as many and 24 more: 12 and 36', O.solve(two({ 'B:d': 24, A: '?', B: '?' })).answers.map(a => a.value), [12, 36]);
check('and what it is called, and drawn as', [O.noun(two({}), 'B:d'), O.view(two({ 'B:d': 24 })).groups.map(g => [g.id, g.pieces, g.label])], ['skillnaden mellan blocken', [['B:d', [1, 2], 'skillnad']]]);
check('what a model is called in the list', [O.nameOf(O.blank()), O.nameOf(two({})), O.nameOf(O.setTitle(two({}), ' Sidan 45,  uppgift 12 '))], ['Utan namn', 'Moa och Ella', 'Sidan 45, uppgift 12']);

/* ── Changes ────────────────────────────────────────────────────────── */

let m = O.blank();
m = O.setCount(m, 'A', 'bits', 3);
check('bits are counted, and stop at twelve and one', [m.rows[0].bits, O.setCount(m, 'A', 'bits', 40).rows[0].bits, O.setCount(m, 'A', 'bits', 0).rows[0].bits], [3, 12, 1]);
check('with another piece a block can have no equal bits', O.setCount(O.setCount(m, 'A', 'x', 2), 'A', 'bits', 0).rows[0].bits, 0);
check('and gets one back when the other pieces go', O.setCount(O.setCount(O.setCount(m, 'A', 'x', 1), 'A', 'bits', 0), 'A', 'x', 0).rows[0].bits, 1);
check('no more marks than bits', [O.setCount(m, 'A', 'mark', 9).rows[0].mark, O.setCount(O.setCount(m, 'A', 'mark', 3), 'A', 'bits', 2).rows[0].mark], [3, 2]);
check('a change that changes nothing is the same model', O.setCount(m, 'A', 'bits', 3) === m, true);
check('and the model before a change is left as it was', (() => { const a = O.blank(); O.setCount(a, 'A', 'bits', 5); return a.rows[0].bits; })(), 1);
m = O.write(m, 'A.2', 12);
check('a number is written in the bit that was tapped', [m.values, m.at, O.slotOf(m, 'A.b'), O.view(m).values], [{ 'A.b': 12 }, { A: 2 }, 'A.2', { 'A.2': '12' }]);
check('and in the first one when that bit is gone', O.slotOf(O.setCount(m, 'A', 'bits', 2), 'A.b'), 'A.0');
m = O.write(m, 'A', '?');
check('an answer that is right stands where the question mark did', [O.view(O.setAnswer(m, 36)).values.A, O.view(O.setAnswer(m, 36)).answer, O.view(O.setAnswer(m, 35)).values.A, O.view(O.setAnswer(m, 35)).answer], ['36', 'A', '?', null]);
check('a number taken away', O.write(m, 'A.0', null).values, { A: '?' });
check('a place that goes takes its number with it', O.setCount(O.write(O.setCount(m, 'A', 'x', 1), 'A.3', 5), 'A', 'x', 0).values, { 'A.b': 12, A: '?' });
let three = O.clean({ rows: [{ name: 'a', bits: 1 }, { name: 'b', bits: 2 }, { name: 'c', bits: 3 }], values: { A: 1, 'B.b': 2, C: 3, T: '?' }, at: { B: 1, C: 2 } });
three = O.dropRow(three, 'B');
check('a block taken away: the numbers after it move with their block', [three.rows.map(x => x.name), three.values, three.at], [['a', 'c'], { A: 1, B: 3, T: '?' }, { B: 2 }]);
check('one block left has no "together"', O.dropRow(three, 'A').values, { A: 3 });
check('the last block stays', O.dropRow(O.blank(), 'A').rows.length, 1);
check('four blocks at most', [1, 2, 3, 4, 5].reduce(o => O.addRow(o), O.blank()).rows.length, 4);
const frac = O.clean({ rows: [{ bits: 5, mark: 2 }], values: { 'A:u': 18 } });
check('the bits not marked get a block of their own, with their number', [O.setRest(frac, true).rest, O.setRest(frac, true).values], [{ name: '', bits: 2, mark: 0 }, { R: 18 }]);
check('and back again', O.setRest(O.setRest(frac, true), false).values, { 'A:u': 18 });
check('no extra block where nothing is marked, or beside a second block', [O.setRest(O.blank(), true).rest, O.addRow(O.setRest(frac, true)).rows.length], [null, 1]);
check('nor in a link, or where the second block has the marks', [O.clean({ rows: [{ bits: 3, mark: 1 }, { bits: 2 }], rest: { bits: 2, mark: 1 } }).rest, O.setRest(model([{ bits: 3, mark: 1 }, { bits: 2 }]), true).rest], [null, null]);
check('an extra block has two parts at least, and twelve at most', [0, 1, 2, 40].map(n => O.setCount(O.setRest(frac, true), 'R', 'bits', n).rest.bits), [2, 2, 2, 12]);
check('the marks taken off take the extra block along', O.setCount(O.setRest(frac, true), 'A', 'mark', 0).rest, null);

/* ── Where to start, links, what is kept ────────────────────────────── */

every('there is a start for every kind, and it is a model', P.TYPES, t => {
  const s = O.start(t.id);
  return (O.isBlank(s) || JSON.stringify(O.clean(s)) !== JSON.stringify(s) || Object.keys(s.values).length > 0) && `${t.id}: ${JSON.stringify(s)}`;
});
every('a model in a link comes back as it was', [...random.slice(0, 1200).map(x => x.own), ...clean.slice(0, 600).map(x => x.c), O.blank(), O.setAnswer(O.setTitle(two({ T: 48, B: '?' }), 'Å ä ö 😀 "’'), 36)], o => {
  const text = O.encode(o);
  if (!/^[\w-]+$/.test(text)) return text;
  return JSON.stringify(O.decode(text)) !== JSON.stringify(o) && `${JSON.stringify(o)} became ${JSON.stringify(O.decode(text))}`;
});
check('what is no model is refused', ['', 'x', '!!', 'e30', O.encode(O.blank()).slice(0, -3), 'a'.repeat(7000), null, 5].map(O.decode), Array(8).fill(null));
check('nor is a text longer than any model\'s, whatever is in it', [10, 6000].map(n => { const o = O.decode(Buffer.from(JSON.stringify({ r: [['Moa', 2, 0, 0]] }) + ' '.repeat(n)).toString('base64url')); return o && o.rows[0].name; }), ['Moa', null]);
const wild = O.clean({ title: 'x'.repeat(99), rows: [{ name: 'a\u0000b\n c', bits: 99, x: -1, mark: 40, names: ['no'] }, null, { bits: 'two', x: 9 }, {}, {}, {}], rest: { bits: 3 }, values: { A: 'b', 'A.b': -2, B: 1e12, 'C.x3': 4.00001, T: '?', __proto__: { q: 1 }, Z: 3 }, at: { A: 4.5, B: 0, Q: 1 }, answer: 'x' });
check('anything can be read, and what comes of it is a model', [wild.title.length, wild.rows.length, wild.rows[0], wild.rows[1], wild.rows[2].x, wild.rest, wild.values, wild.at, wild.answer],
  [60, 4, { name: 'a b c', bits: 12, x: 0, mark: 12, names: [] }, { name: '', bits: 1, x: 0, mark: 0, names: [] }, 4, null, { 'C.x3': 4, T: '?' }, { B: 0 }, null]);
check('what is none is null', [O.clean(null), O.clean([]), O.clean({}), O.clean({ rows: [] })], [null, null, null, null]);
let shelf = O.cleanShelf(null);
check('nothing kept: an empty list', shelf, { list: [], open: null });
shelf = O.shelve(shelf, two({ T: 48 }), '2026-12-22');
shelf = O.shelve(shelf, O.blank(), '2026-12-23');
check('the newest first, and open', [shelf.list.map(e => e.id), shelf.open], [[2, 1], 2]);
shelf = O.shelve(shelf, O.start('jmf'), '2026-12-23');
check('a blank one does not stay when another is begun', shelf.list.map(e => e.id), [3, 1]);
check('thirty at most, the oldest go', (() => { let s = shelf; for (let i = 0; i < 40; i++) s = O.shelve(s, O.start('lika'), '2026-12-24'); return [s.list.length, s.list[0].id, s.list[29].id]; })(), [30, 43, 14]);
check('read back as it was kept', O.cleanShelf(JSON.parse(JSON.stringify(shelf))), shelf);
check('rubbish among the kept is dropped, and the first one opened', (() => { const s = O.cleanShelf({ list: [{ id: 'x', own: O.blank() }, { id: 2, own: null }, { id: 5, day: 'igår', own: O.blank() }, { id: 5, own: O.blank() }], open: 9 }); return [s.list.map(e => [e.id, e.day]), s.open]; })(), [[[5, null]], 5]);

console.log(`\n${checks - failures.length} of ${checks} checks passed.`);
process.exitCode = failures.length ? 1 : 0;
