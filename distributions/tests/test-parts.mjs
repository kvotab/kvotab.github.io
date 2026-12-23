#!/usr/bin/env node
/* ==========================================================================
   distributions.html's other parts in Node: what is not a family.

     node distributions/tests/test-parts.mjs [--verbose] [sections, by number: all of them]

   1. The page's state (state.js): what a new one holds, a set written and
      read back, by a file and by a link, and what is made of a damaged one.
   2. A set in a link (link.js): packed and unpacked, and every refusal.
   3. Undo and redo (history.js).
   4. Mixtures (mixture.js) against mpmath (parts-ref.json).
   5. Rank correlations (correlate.js): the ranks against SciPy, the draws'
      correlation against the one asked for, by every sampling scheme, and
      what would let pairs hold that cannot.
   6. Fits to percentiles (pointfit.js) against SciPy's.
   7. The parametric bootstrap (bootstrap.js) against the published tables
      for fitted distributions and against formulas.
   8. The distributions as Kompartment writes them (code.js), read by its own
      reader (test-code.py runs the Python).
   9. The small rules: a number stepped, a decimal comma told, a probability
      between two values, the marks, the search of the Help, the colours of
      a picture.
   10. Expectations (expect.js) and what the Calculate tab makes of them
      (calcmath.js), for data, tables and mixtures, whose quantile functions
      jump, against exact values.

   parts-ref.json is gen-parts-ref.py's. Exit status 0 when every check
   passes.
   ========================================================================== */

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const imp = (name) => import(path.join(HERE, '..', 'js', name));
const VERBOSE = process.argv.includes('--verbose');
const chosen = process.argv.slice(2).filter((a) => /^\d+$/.test(a)).map(Number);
const on = (section) => !chosen.length || chosen.includes(section);
const ref = JSON.parse(fs.readFileSync(path.join(HERE, 'parts-ref.json'), 'utf8'));

let checks = 0;
let failed = 0;
function check(label, ok, detail = '') {
  checks++;
  if (!ok) { failed++; console.log(`FAIL  ${label}${detail !== '' ? `: ${detail}` : ''}`); } else if (VERBOSE) console.log(`ok    ${label}`);
}
const val = (v) => (v === 'nan' ? NaN : v === 'inf' ? Infinity : v === '-inf' ? -Infinity : v);
function close(got, want, rtol, atol = 0) {
  if (Number.isNaN(want)) return Number.isNaN(got);
  if (!Number.isFinite(want)) return got === want;
  return Number.isFinite(got) && Math.abs(got - want) <= Math.max(rtol * Math.abs(want), atol);
}
const near = (label, got, want, rtol, atol = 0) => check(label, close(got, want, rtol, atol), `${got} vs ${want}`);
const same = (label, got, want) => { const [g, w] = [got, want].map((v) => JSON.stringify(v)); check(label, g === w, g === w ? '' : `${(g ?? 'undefined').slice(0, 400)} vs ${(w ?? 'undefined').slice(0, 400)}`); };
const throws = (label, f, words) => {
  let said = null;
  try { f(); } catch (e) { said = e.message; }
  check(label, said !== null && (!words || said.includes(words)), said === null ? 'nothing thrown' : said);
};
const throwsLater = async (label, f, words) => {
  let said = null;
  try { await f(); } catch (e) { said = e.message; }
  check(label, said !== null && (!words || said.includes(words)), said === null ? 'nothing thrown' : said);
};
const copy = (v) => JSON.parse(JSON.stringify(v));

/* ---- 1. the state ------------------------------------------------------------------------ */

const S = await imp('state.js');
const { FAMILIES } = await imp('families.js');
if (on(1)) {
  const st = S.initialState();
  same('a new state has no distribution', st.dists, []);
  st.dists = S.exampleDists();
  st.active = st.dists[0].id;
  check('a first visit is told from one with work in it', S.isExample(st));
  same('the example is a lognormal and a gamma', st.dists.map((d) => [S.letterOf(d), d.family, d.param]), [['A', 'lognormal', 'gm-gsd'], ['B', 'gamma', 'mean-sd']]);
  const changed = { ...st, dists: copy(st.dists) };
  changed.dists[1].values['mean-sd'].sd = '9';
  check('a number changed is work', !S.isExample(changed));
  check('a distribution removed is work', !S.isExample({ ...st, dists: st.dists.slice(1) }));
  check('data to fit are work', !S.isExample({ ...st, fit: { ...st.fit, text: '1 2 3' } }));
  check('percentiles to fit are work', !S.isExample({ ...st, fit: { ...st.fit, points: '5 1' } }));
  check('which one is hidden is work', !S.isExample({ ...st, dists: st.dists.map((d, i) => ({ ...d, visible: i > 0 })) }));

  /* new ones take the first free slot; there are sixteen */
  const many = [];
  for (let i = 0; i < 16; i++) many.push(S.blankDist(many, 'family', FAMILIES[i].id));
  same('sixteen letters', many.map(S.letterOf).join(''), 'ABCDEFGHIJKLMNOP');
  check('and no seventeenth', S.blankDist(many) === null);
  check('a freed letter is taken again', S.letterOf(S.blankDist(many.filter((d) => d.slot !== 6))) === 'G');
  check('every distribution has an id of its own', new Set(many.map((d) => d.id)).size === 16);

  /* a set with one of every kind, there and back */
  const full = S.initialState();
  const add = (kind, family, more) => { const d = Object.assign(S.blankDist(full.dists, kind, family), more); full.dists.push(d); return d; };
  add('family', 'weibull', { name: 'Life — “x”\n', fitInfo: { method: 'mle', n: 40, logL: -12.5, aic: 29, rms: null, se: { k: 0.1 }, params: { k: 2, lambda: 3 } }, data: [1, 2.5, 3e-7], dataLabel: 'file.csv' });
  add('family', 'normal', { param: 'known', known: [{ prop: 'mean', p: '', value: '3' }, { prop: 'q', p: '95', value: '7,5' }], _lastParams: { mu: 3, sigma: 2 }, trunc: { lo: '5', hi: '', by: 'percentile' } });
  add('empirical', 'normal', { data: [3, 1, 2, 2, 5.5], dataLabel: 'typed' }).emp.comma = true;
  add('table', 'normal', { visible: false }).table = { mode: 'pmf', text: '1 0,5\n2 0,5', comma: true };
  add('mix', 'normal', { mix: { weights: { A: '0.5', B: '1/2', C: '' } }, shift: '-2' });
  add('mc', 'normal').mc = { expr: 'A + max(B, 0)', n: '5000', seed: '7', scheme: 'sobol', method: 'ecdf' };
  full.active = full.dists[2].id;
  full.tab = 'calc';
  full.sideWidth = 512;
  Object.assign(full.chart, { top: 'hazard', bottom: 'none', logx: true, pmin: '1', markPct: true, markP: '10 90', shade: true, sa: '1', xname: 'Flow, m³/s', bins: { rule: 'count', value: '12' } });
  full.fit.text = '1, 2, 3\n4';
  full.fit.families = { continuous: ['normal'], discrete: null };
  full.fit.points = '5 1\n95 9';
  full.sample.corr = [{ a: 'A', b: 'C', r: '0.7' }];
  full.sample.skip = [full.dists[3].id];
  const text = S.setText(full);
  const back = S.readState(JSON.parse(text));
  const whole = { ...copy(full), tab: 'chart', sideWidth: null };
  same('a set through a file is the set', back, whole);
  check('the file holds no column width and no open tab', !/sideWidth|"tab"/.test(text));
  check('a list of numbers is on one line of the file', text.includes('"data": [3,1,2,2,5.5]'));
  check('the file ends in a line break', text.endsWith('}\n') && !text.includes('\r'));
  /* a text that looks like the mark a list of numbers is written by */
  const odd = copy(full);
  odd.fit.text = `${String.fromCharCode(0)}list 99`;
  check('a text like the mark of a list is written as it is', S.readState(JSON.parse(S.setText(odd))).fit.text === odd.fit.text);

  /* through a link: what the kinds use, by letters */
  const linked = S.readState(JSON.parse(S.linkText(full)));
  check('a link holds no data of the Fit tab', linked.fit.text === '' && linked.fit.points === '');
  same('the letters, kinds and names', linked.dists.map((d) => [d.slot, d.kind, d.name, d.visible]), full.dists.map((d) => [d.slot, d.kind, d.name, d.visible]));
  same('the chart', linked.chart, full.chart);
  same('the sample, with the one left out by its new id', { ...linked.sample, skip: linked.sample.skip.length }, { ...full.sample, skip: 1 });
  check('left out: the same distribution', linked.dists.find((d) => d.id === linked.sample.skip[0]).slot === 3);
  check('selected: the same distribution', linked.dists.find((d) => d.id === linked.active).slot === 2);
  same('the parts of each kind', linked.dists.map((d) => [d.emp, d.table, d.mix, d.mc]), full.dists.map((d) => [d.emp, d.table, d.mix, d.mc]));
  same('a fit is said to be one', linked.dists[0].fitInfo, full.dists[0].fitInfo);
  same('data, and where they came from', [linked.dists[0].data, linked.dists[0].dataLabel, linked.dists[2].data], [full.dists[0].data, 'file.csv', full.dists[2].data]);
  same('known values, and where their search starts', [linked.dists[1].known, linked.dists[1]._lastParams, linked.dists[1].trunc], [full.dists[1].known, full.dists[1]._lastParams, full.dists[1].trunc]);
  /* the leaner text of a set of families is short */
  const plain = S.initialState();
  plain.dists = S.exampleDists();
  check('a link of two families holds nothing of the other kinds', !/"mc"|"emp"|"table"|"mix"|"fitInfo"/.test(S.linkText(plain).replace(/"calc".*/, '')));

  /* reading what is no set, and a damaged one */
  for (const bad of [null, undefined, 3, 'x', [], {}, { v: 2, dists: [] }, { v: 1 }, { v: 1, dists: 'A' }]) check(`no set: ${JSON.stringify(bad)}`, S.readState(bad) === null);
  const hurt = S.readState({
    v: 1, tab: 'nowhere', active: 7, sideWidth: -3, junk: { a: 1 },
    chart: { top: 'nonsense', bottom: 4, logx: 'yes', pmin: 5, xname: { a: 1 }, extra: 1, bins: 'fd' }, stats: null, fit: [1, 2], calc: { a: 7, mcScheme: 'magic' },
    sample: { corr: [{ a: 'A', b: 'B', r: 0.5 }, { a: 'AB', b: 'C' }, 4, null, { a: 'Z', b: 'A', r: '1' }], skip: [1, 'x'], scheme: 'none' },
    dists: [
      { slot: 0, kind: 'family', family: 'no such', id: 'same' }, { slot: 0, kind: 'mc' }, { slot: 1, kind: 'odd', family: 'normal', id: 'same', name: 5, values: { 'mu-sigma': { mu: 1, sigma: null } } },
      { slot: 99 }, { slot: 1.5 }, 'x', null, { slot: 2, kind: 'mix', mix: { weights: { A: 1, bb: 2, Z: 3, C: { x: 1 } } }, data: [1, 'a', null, 2], fitInfo: { method: 'guess' } },
      { slot: 3, kind: 'empirical', emp: { method: 7, log: 'x' }, trunc: { by: 'nonsense', lo: 3, kept: { by: 'value', lo: 1 } }, fitInfo: { method: 'mle', se: { a: 'x' }, params: { mu: 1, b: null } } },
    ],
  });
  same('of two in one slot the first is kept, and nothing without a slot', hurt.dists.map((d) => d.slot), [0, 1, 2, 3]);
  check('no two with one id', new Set(hurt.dists.map((d) => d.id)).size === 4);
  same('an unknown family is a normal', [hurt.dists[0].family, hurt.dists[0].param, Object.keys(hurt.dists[0].values)], ['normal', 'mu-sigma', ['mu-sigma']]);
  same('an unknown kind is a family; numbers become text', [hurt.dists[1].kind, hurt.dists[1].name, hurt.dists[1].values], ['family', '5', { 'mu-sigma': { mu: '1', sigma: '' } }]);
  same('weights only for letters', hurt.dists[2].mix.weights, { A: '1', C: '' });
  same('data are the numbers among them', hurt.dists[2].data, [1, 2]);
  same('a fit by no method the page has is none', hurt.dists[2].fitInfo, null);
  same('a fit keeps the numbers it has', hurt.dists[3].fitInfo, { method: 'mle', n: null, logL: null, aic: null, rms: null, se: null, params: { mu: 1 } });
  same('truncation by value, the other bounds kept', hurt.dists[3].trunc, { lo: '3', hi: '', by: 'value', kept: { by: 'value', lo: '1', hi: '' } });
  same('a setting takes the type of its default', [hurt.chart.top, hurt.chart.bottom, hurt.chart.logx, hurt.chart.pmin, hurt.chart.xname, hurt.chart.extra, hurt.chart.bins], ['pdf', 'cdf', false, '5', '', undefined, { rule: 'fd', value: '' }]);
  same('the tab, the width and the one selected', [hurt.tab, hurt.sideWidth, hurt.active === hurt.dists[0].id], ['chart', null, true]);
  same('pairs of letters', hurt.sample.corr, [{ a: 'A', b: 'B', r: '0.5' }]);
  same('schemes', [hurt.sample.scheme, hurt.calc.mcScheme], ['random', 'random']);
  check('a stored name with a prototype’s name does no harm', S.readState(JSON.parse('{"v":1,"dists":[{"slot":0,"kind":"family","family":"__proto__","param":"constructor","values":{"__proto__":{"a":1}}}],"chart":{"__proto__":{"logx":true}}}')).chart.logx === false && ({}).logx === undefined);

  /* the shading as it was once kept: a setting of the Calculate tab */
  const older = S.readState({ v: 1, dists: [], calc: { a: '2', b: '5', shade: true } });
  same('an older set keeps its shading', [older.chart.shade, older.chart.sa, older.chart.sb], [true, '2', '5']);
  const newer = S.readState({ v: 1, dists: [], calc: { a: '2', b: '5', shade: true }, chart: { shade: false, sa: '7' } });
  same('and one written since its own', [newer.chart.shade, newer.chart.sa], [false, '7']);
}

/* ---- 2. a set in a link ------------------------------------------------------------------ */

const L = await imp('link.js');
if (on(2)) {
  const st = S.initialState();
  st.dists = S.exampleDists();
  /* the last cannot be packed: more bytes than a call takes as its arguments */
  let seed = 1;
  const noise = Array.from({ length: 200000 }, () => { seed = (seed * 16807) % 2147483647; return String.fromCharCode(33 + (seed % 90)); }).join('');
  const texts = ['', 'a', 'åäö — 😀 \u0000 “x”', JSON.stringify(st), S.linkText(st), '0123456789'.repeat(30000), noise];
  for (const t of texts) {
    const packed = await L.pack(t);
    check(`${t.length} characters packed in those an address takes`, /^d1\.[A-Za-z0-9_-]*\.[0-9a-f]{8}$/.test(packed), packed.slice(0, 60));
    check(`${t.length} characters there and back`, await L.unpack(packed) === t);
    /* against Node's own deflate and FNV by its definition, both ways */
    const [, body, sum] = packed.split('.');
    check(`${t.length} characters: what is packed is raw deflate`, zlib.inflateRawSync(Buffer.from(body, 'base64url')).toString('utf8') === t);
    let h = 2166136261n;
    for (const b of Buffer.from(t, 'utf8')) h = ((h ^ BigInt(b)) * 16777619n) & 0xffffffffn;
    check(`${t.length} characters: the check is FNV-1a`, h.toString(16).padStart(8, '0') === sum);
    check(`${t.length} characters: packed by another deflate`, await L.unpack(`d1.${zlib.deflateRawSync(Buffer.from(t, 'utf8'), { level: 1 }).toString('base64url')}.${sum}`) === t);
    check(`${t.length} characters: as it is`, await L.unpack(`u1.${Buffer.from(t, 'utf8').toString('base64url')}.${sum}`) === t);
  }
  const small = await L.pack(S.linkText(st));
  check('two distributions are an address of under 900 characters', small.length < 900, small.length);
  const [kind, body, sum] = small.split('.');
  await throwsLater('one character short', () => L.unpack(small.slice(0, -1)), 'not whole');
  await throwsLater('a character changed', () => L.unpack(`${kind}.${body.slice(0, 40)}${body[40] === 'A' ? 'B' : 'A'}${body.slice(41)}.${sum}`), 'not whole');
  await throwsLater('the check of another', () => L.unpack(`${kind}.${body}.00000000`), 'not whole');
  await throwsLater('a character an address does not take', () => L.unpack(`${kind}.${body.slice(0, -1)}%.${sum}`), 'not whole');
  await throwsLater('cut in the middle', () => L.unpack(small.slice(0, 100)), 'not whole');
  await throwsLater('another way of writing it', () => L.unpack(`z9.${body}.${sum}`), 'not written in a way');
  await throwsLater('nothing', () => L.unpack(''), 'not written in a way');
  const long = 'x'.repeat(5000);
  await throwsLater('more than the page takes', async () => L.unpack(await L.pack(long), { most: 1000 }), 'more than the page takes');
  /* a small address that unpacks to a great deal is stopped on the way */
  const bomb = Buffer.alloc(60e6, 120);
  let h = 0x811c9dc5;
  for (let i = 0; i < bomb.length; i++) h = Math.imul(h ^ 120, 0x01000193);
  await throwsLater('sixty million characters from a small address', () => L.unpack(`d1.${zlib.deflateRawSync(bomb).toString('base64url')}.${(h >>> 0).toString(16).padStart(8, '0')}`), 'more than the page takes');
  const Real = globalThis.DecompressionStream;
  let came = 0;
  globalThis.DecompressionStream = class {
    constructor(form) {
      const real = new Real(form);
      this.writable = real.writable;
      this.readable = real.readable.pipeThrough(new TransformStream({ transform(part, to) { came += part.length; to.enqueue(part); } }));
    }
  };
  await throwsLater('  and with a limit of 25,000', () => L.unpack(`d1.${zlib.deflateRawSync(bomb).toString('base64url')}.00000000`, { most: 25000 }), 'more than the page takes');
  globalThis.DecompressionStream = Real;
  check('  of which little more is unpacked', came > 75000 && came < 5e6, came);
  const raw = Buffer.from([0xff, 0xfe, 0x41]);
  let g = 0x811c9dc5;
  for (const b of raw) g = Math.imul(g ^ b, 0x01000193);
  await throwsLater('bytes that are no text', () => L.unpack(`u1.${raw.toString('base64url')}.${(g >>> 0).toString(16).padStart(8, '0')}`), 'not a text');

  /* a link made once opens for good: this one is of 23 December 2026 */
  const kept = 'd1.ZVNNb6MwEP0r6J0nEWSFVvjWtNeVVuqx6mECBqxgjGwnTRXx31fjUJpsb-M39ntvPnzFGaogcB3NWUNhD0JjQgxQb1eYBgpPIITBRaiccDSjYC1bM3yCMLKVZy8uaMoa7rIC9JVVGJ23PIAwsWcLBXvaBNNZBuHMw0kHqOs3mGIolKJ4Q7CjEvM802Jmv5opfpoJvWkjFIqtMER_GmvhHJzwgNAbKIBwEG9JH_Od28F1Pwx3dtOF5sHuAqVIxHIQEoDdvdPn1eludWrNRahMMIdBQ7U8BE0JVVd8aNP1MUk8QeEXCHvhF9J3Qt2zj5KMboJC3bRSiYvR2fU4uO4CFf1Jp_hzlQi9-3jhyF9JOb-ynQYpabkzWTNCId_KCCfLFyhU1bYC4XJLpSjhIm3G5NWfpBS0a5MkPRMs--MfzeN3mQlozP-Qa_QD8LeOj2fZCMqqtBU9390OfLMSDou5ZRsbFyizr2exESLfetqYzkhUEibtaz1Gk6pHQVlJWZFTtispK3PKfotcLpKUVVViSb0SmjGNPJehh7rXSc_z2DgriNZNGhmhdt6nP8TLFzos2-uhsMm3JWSo4WgmqLf3ef4H.17c8cc87';
  const back = S.readState(JSON.parse(await L.unpack(kept)));
  same('an old link still opens: its distributions', back.dists.map((d) => [S.letterOf(d), d.kind, d.family, d.name, d.visible, d.shift, d.trunc.lo]),
    [['A', 'family', 'normal', 'Dose, dag 1', true, '', ''], ['B', 'family', 'lognormal', '', true, '1.5', '2'], ['C', 'mix', 'normal', '', false, '', '']]);
  same('  their numbers', [back.dists[0].values['mu-sigma'], back.dists[1].values['gm-gsd'], back.dists[2].mix.weights], [{ mu: '5', sigma: '2,5' }, { gm: '10', gsd: '2' }, { A: '3', B: '1' }]);
  same('  its chart, its pairs and the one selected', [back.chart.top, back.chart.logx, back.chart.xname, back.sample.corr, S.letterOf(back.dists.find((d) => d.id === back.active))], ['cdf', true, 'dos, mSv', [{ a: 'A', b: 'B', r: '-0.5' }], 'B']);

  same('an address with a set', L.readHash('#set=d1.abc.01234567'), { set: 'd1.abc.01234567' });
  same('a place of the Help', L.readHash('#help-fit-methods'), { help: 'help-fit-methods' });
  same('a family’s card', L.readHash('#fam-lognormal'), { help: 'fam-lognormal' });
  for (const none of ['', '#', '#set=', '#help-', '#help-<b>', '#other', '#HELP-x', null]) same(`neither: ${none}`, L.readHash(none), null);
}

/* ---- 3. undo and redo ---------------------------------------------------------------------- */

const H = await imp('history.js');
if (on(3)) {
  const nameOf = (d) => S.letterOf(d) + (d.name ? ` · ${d.name}` : '');
  let clock = 0;
  const st = { ...S.initialState(), dists: S.exampleDists() };
  st.active = st.dists[0].id;
  const h = H.makeHistory({ nameOf, now: () => clock, limit: 5 });
  const text = () => JSON.stringify(st.dists.map(({ data, ...d }) => [d, data]));
  const put = (back) => { st.dists = back.dists; st.active = back.active; if (back.settings) Object.assign(st, back.settings); };
  check('the first state seen is no step', !h.see(st) && !h.canUndo());
  check('nor is the same one again', !h.see(st) && !h.canUndo());
  st.active = st.dists[1].id;
  st.tab = 'fit';
  st.chart.logx = true;
  check('a selection, a tab and a setting are none', !h.see(st));
  check('nothing to take back is null', h.undo() === null && h.redo() === null);

  /* typing: one step while it goes on */
  const t0 = text();
  const a = () => st.dists.find((d) => d.slot === 0);
  for (const v of ['1', '12', '12.5']) { a().values['gm-gsd'].gm = v; h.see(st); clock += 500; }
  check('typing is one step', h.canUndo() && h.undoLabel() === 'A, parameters changed', h.undoLabel());
  put(h.undo());
  check('undone: as it was', text() === t0);
  check('and that was all of it', !h.canUndo());
  check('it selects the one it changed', st.active === a().id);
  put(h.redo());
  check('redone: as typed last', a().values['gm-gsd'].gm === '12.5' && !h.canRedo());
  /* typing after an undo or a redo does not go on in the step undone to */
  a().values['gm-gsd'].gm = '13';
  h.see(st);
  put(h.undo());
  check('typing after a redo is a step of its own', a().values['gm-gsd'].gm === '12.5', a().values['gm-gsd'].gm);
  a().values['gm-gsd'].gsd = '3';
  h.see(st);
  clock += 100;
  a().values['gm-gsd'].gsd = '4';
  h.see(st);
  check('a change after an undo leaves nothing to redo', !h.canRedo());
  put(h.undo());
  check('another field is a step of its own', a().values['gm-gsd'].gsd === '2' && a().values['gm-gsd'].gm === '12.5');
  /* and typing on after an undo */
  a().values['gm-gsd'].gm = '99';
  h.see(st);
  put(h.undo());
  check('typing after an undo is a step of its own', a().values['gm-gsd'].gm === '12.5');
  /* time passes: another step */
  a().values['gm-gsd'].gm = '14';
  h.see(st);
  clock += 10000;
  a().values['gm-gsd'].gm = '15';
  h.see(st);
  put(h.undo());
  check('typing after a while is another step', a().values['gm-gsd'].gm === '14');
  /* nor does it go on in the step before the one taken back, however soon */
  clock += 10000;
  a().values['gm-gsd'].gm = '20';
  h.see(st);
  a().values['gm-gsd'].gsd = '7';
  h.see(st);
  put(h.undo());
  a().values['gm-gsd'].gm = '21';
  h.see(st);
  put(h.undo());
  check('typing on in the field before the one undone is a step of its own', a().values['gm-gsd'].gm === '20', a().values['gm-gsd'].gm);
  put(h.undo());
  /* typed and put back: no step */
  const before = h.undoLabel();
  clock += 10000;
  const was = a().name;
  a().name = 'X';
  h.see(st);
  check('a name typed', h.undoLabel() === 'A · X, name changed', h.undoLabel());
  a().name = was;
  h.see(st);
  check('and taken away again leaves no step', h.undoLabel() === before, h.undoLabel());

  /* adding, hiding, removing: the words, and the data back as the same list */
  const data = [1, 2, 3];
  const e = S.blankDist(st.dists, 'empirical');
  e.data = data;
  st.dists.push(e);
  h.see(st);
  check('added', h.undoLabel() === 'C added', h.undoLabel());
  e.visible = false;
  h.see(st);
  check('hidden', h.undoLabel() === 'C hidden', h.undoLabel());
  st.dists = st.dists.filter((d) => d !== e);
  st.active = st.dists[0].id;
  h.see(st);
  check('removed', h.undoLabel() === 'C removed', h.undoLabel());
  put(h.undo());
  check('back, with its data and selected', st.dists.length === 3 && st.dists[2].data === data && st.active === e.id && st.dists[2].visible === false);
  check('what is put back is a copy: an edit does not reach the history', st.dists[2] !== e);
  st.dists[2].data = [1, 2, 3, 4];
  h.see(st);
  check('other data are a step', h.undoLabel() === 'C, data changed', h.undoLabel());
  put(h.undo());
  check('undone: the data as they were', st.dists[2].data === data);
  for (const [what, make, words] of [
    ['a family', (d) => { d.family = 'gamma'; d.param = 'k-theta'; }, 'A, family changed'],
    ['a parameterisation', (d) => { d.param = 'mu-sigma'; d.values['mu-sigma'] = { mu: '1', sigma: '2' }; }, 'A, given another way'],
    ['a shift', (d) => { d.shift = '3'; }, 'A, shift changed'],
    ['a truncation', (d) => { d.trunc.lo = '3'; }, 'A, truncation changed'],
    ['weights', (d) => { d.mix.weights.B = '1'; }, 'A, weights changed'],
    ['two at once', (d) => { d.shift = '3'; d.name = 'y'; }, 'A · y changed'],
  ]) {
    const from = copy(st.dists).map((d, i) => ({ ...d, data: st.dists[i].data }));
    const to = copy(st.dists).map((d, i) => ({ ...d, data: st.dists[i].data }));
    make(to[0]);
    check(`in words: ${what}`, H.describeChange(from, to, nameOf).label === words, H.describeChange(from, to, nameOf).label);
  }

  /* a whole set in the place of another: its settings with it */
  Object.assign(st.stats, { digits: 8 });
  Object.assign(st.calc, { a: '3' });
  Object.assign(st.sample, { n: '77' });
  const old = copy({ chart: st.chart, stats: st.stats, fit: st.fit, calc: st.calc, sample: st.sample });
  h.see(st);
  const prev = { ...st };
  const next = { ...S.initialState(), dists: S.exampleDists().slice(0, 1) };
  next.active = next.dists[0].id;
  Object.assign(st, next);
  h.see(st, { label: 'set opened', was: prev });
  check('a set opened is one step', h.undoLabel() === 'set opened' && st.dists.length === 1);
  const back = h.undo();
  same('it brings the settings back, those of every tab', [back.settings, back.dists.length], [old, 3]);
  put(back);
  check('and forward again', h.redoLabel() === 'set opened');
  const fwd = h.redo();
  check('with the new one’s settings', fwd.settings.chart.logx === false && fwd.dists.length === 1);
  put(fwd);
  /* no more steps than the limit */
  for (let i = 0; i < 9; i++) { st.dists[0].shift = String(i); h.seal(); h.see(st); }
  let steps = 0;
  while (h.canUndo()) { put(h.undo()); steps++; }
  check('five steps are kept', steps === 5 && st.dists[0].shift === '3', `${steps}, ${st.dists[0].shift}`);
  while (h.canRedo()) put(h.redo());
  check('and all redone', st.dists[0].shift === '8');
}

/* ---- 4. mixtures ------------------------------------------------------------------------------ */

const { makeDistribution } = await imp('dist.js');
const { mixture } = await imp('mixture.js');
const { specKey } = await imp('signature.js');
const { drawSample, uniforms, uniformsFor, drawAt, sampleJob, SCHEMES } = await imp('sampling.js');
const { ksDistance, ksPValue } = await imp('fit.js');
const mix = (parts, more = {}) => makeDistribution({ family: 'mixture', parts: parts.map(([w, spec], i) => ({ w, letter: 'ABCDEFG'[i], spec })), ...more });
const N = (mu, sigma) => ({ family: 'normal', params: { mu, sigma } });
if (on(4)) {
  for (const c of ref.mixtures) {
    const D = mix(c.parts.map((p) => [p.w, { family: p.family, params: p.params }]));
    const at = `mixture, ${c.name}:`;
    c.x.forEach((x, i) => {
      near(`${at} density at ${x}`, D.pdf(x), val(c.pdf[i]), 1e-11);
      near(`${at} cdf at ${x}`, D.cdf(x), val(c.cdf[i]), 1e-11);
      near(`${at} 1 − cdf at ${x}`, D.sf(x), val(c.sf[i]), 1e-11);
      near(`${at} ln cdf at ${x}`, D.logcdf(x), Math.log(val(c.cdf[i])), 1e-10, 1e-12);
      near(`${at} ln (1 − cdf) at ${x}`, D.logsf(x), Math.log(val(c.sf[i])), 1e-10, 1e-12);
    });
    c.u.forEach((u, i) => near(`${at} quantile at ${u}`, D.quantile(u), val(c.ppf[i]), 1e-9, 1e-9));
    c.q.forEach((q, i) => near(`${at} upper quantile at ${q}`, D.isf(q), val(c.isf[i]), 1e-9));
    const s = D.stats();
    for (const [name, want] of Object.entries(c.stats)) near(`${at} ${name}`, s[name], val(want), name === 'entropy' ? 1e-8 : 1e-9, 1e-9);
    if (!('gm' in c.stats)) check(`${at} no geometric mean with values below zero`, Number.isNaN(s.gm));
    near(`${at} density at the mode`, D.pdf(s.mode), c.peak, 1e-9);
    /* the weights need not add up to 1 */
    const E = mix(c.parts.map((p) => [7 * p.w, { family: p.family, params: p.params }]));
    near(`${at} weights seven times as large`, E.cdf(c.x[2]), val(c.cdf[2]), 1e-11);
  }

  /* counts */
  const c = ref.counts;
  const P = mix(c.lambda.map((l, i) => [c.w[i], { family: 'poisson', params: { lambda: l } }]));
  check('counts are counts', P.kind === 'discrete' && P.integer);
  c.k.forEach((k, i) => { near(`counts: probability of ${k}`, P.pdf(k), c.pmf[i], 1e-12); near(`counts: cdf at ${k}`, P.cdf(k), c.cdf[i], 1e-12); });
  c.u.forEach((u, i) => check(`counts: quantile at ${u}`, Object.is(P.quantile(u), c.ppf[i]), `${P.quantile(u)} vs ${c.ppf[i]}`));
  for (const name of ['mean', 'variance', 'skewness', 'kurtosis', 'entropy']) near(`counts: ${name}`, P.stats()[name], c[name], 1e-11);
  check('counts: 1 − cdf and its inverse', P.isf(P.sf(20)) === 20 && P.isf(P.sf(20) * 1.0001) === 20 && P.isf(P.sf(20) * 0.9999) === 21);

  /* a mixture of one, and of two alike, is the distribution itself */
  for (const parts of [[[2, N(3, 2)]], [[1, N(3, 2)], [3, N(3, 2)]], [[1, N(3, 2)], [0, N(50, 1)]]]) {
    const D = mix(parts);
    const O = makeDistribution(N(3, 2));
    for (const x of [-9, 1, 4, 20]) { near(`alike: density at ${x}`, D.pdf(x), O.pdf(x), 1e-13); near(`alike: 1 − cdf at ${x}`, D.sf(x), O.sf(x), 1e-13); }
    for (const u of [1e-12, 0.3, 0.999]) near(`alike: quantile at ${u}`, D.quantile(u), O.quantile(u), 1e-12);
    for (const k of ['mean', 'sd', 'entropy', 'mad', 'iqr']) near(`alike: ${k}`, D.stats()[k], O.stats()[k], 1e-9);
    near('alike: no skewness', D.stats().skewness, 0, 0, 1e-12);
  }

  /* a mixture within a mixture is the mixture of all the parts */
  const inner = { family: 'mixture', parts: [{ w: 1, letter: 'A', spec: N(0, 1) }, { w: 3, letter: 'B', spec: N(6, 1) }] };
  const nested = mix([[0.5, inner], [0.5, N(3, 0.2)]]);
  const flat = mix([[0.125, N(0, 1)], [0.375, N(6, 1)], [0.5, N(3, 0.2)]]);
  for (const x of [-1, 3.1, 6]) near(`within one another: cdf at ${x}`, nested.cdf(x), flat.cdf(x), 1e-13);
  for (const k of ['mean', 'variance', 'skewness', 'kurtosis', 'entropy', 'mode']) near(`within one another: ${k}`, nested.stats()[k], flat.stats()[k], 1e-8);

  /* between two bounds, by values and by percentiles, against sums over the parts worked out here */
  const phi = (z) => Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI);
  const O = makeDistribution(N(0, 1));
  for (const [lo, hi] of [[-0.5, 1.5], [2, Infinity], [-Infinity, 0.1999]]) {
    const parts = [[0.3, 0, 1], [0.7, 0.2, 0.001]];
    const D = mix(parts.map(([w, m, s]) => [w, N(m, s)]), { trunc: { lo: Number.isFinite(lo) ? lo : null, hi: Number.isFinite(hi) ? hi : null } });
    let Z = 0; let M = 0;
    for (const [w, m, s] of parts) {
      const [a, b] = [(lo - m) / s, (hi - m) / s];
      const mass = a > 0 ? O.sf(a) - O.sf(b) : O.cdf(b) - O.cdf(a);
      Z += w * mass;
      M += w * (m * mass + s * ((Number.isFinite(a) ? phi(a) : 0) - (Number.isFinite(b) ? phi(b) : 0)));
    }
    near(`between ${lo} and ${hi}: the mass kept`, D.truncated.mass, Z, 1e-12);
    near(`between ${lo} and ${hi}: the mean`, D.stats().mean, M / Z, 1e-9);
    same(`between ${lo} and ${hi}: the support`, D.support.map(String), [String(lo), String(hi)]);
    for (const u of [0.01, 0.6, 0.99]) near(`between ${lo} and ${hi}: cdf of the quantile at ${u}`, D.cdf(D.quantile(u)), u, 1e-11);
    check(`between ${lo} and ${hi}: nothing outside`, D.pdf(lo - 1) === 0 && D.cdf(lo - 1) === 0 && D.sf(hi + 1) === 0 && D.pdf(hi + 1) === 0);
  }
  const whole = mix([[0.5, N(0, 1)], [0.5, N(8, 1)]]);
  const mid = mix([[0.5, N(0, 1)], [0.5, N(8, 1)]], { trunc: { by: 'p', lo: 0.1, hi: 0.95 } });
  near('between percentiles: the lower bound', mid.support[0], whole.quantile(0.1), 1e-10);
  near('between percentiles: what is kept', mid.truncated.mass, 0.85, 1e-10);
  near('between percentiles: the median', mid.quantile(0.5), whole.quantile(0.525), 1e-9);
  throws('no probability left between the bounds', () => mix([[0.5, N(0, 1)], [0.5, N(8, 1)]], { trunc: { lo: 900, hi: 901 } }), 'no probability');
  throws('bounds the wrong way round', () => mix([[1, N(0, 1)], [1, N(8, 1)]], { trunc: { lo: 2, hi: 1 } }), 'above the lower');
  check('a part with nothing between the bounds falls away', close(mix([[0.5, { family: 'uniform', params: { a: 0, b: 1 } }], [0.5, N(8, 1)]], { trunc: { lo: 7, hi: null } }).stats().mean, makeDistribution({ ...N(8, 1), trunc: { lo: 7, hi: null } }).stats().mean, 1e-9));
  /* moved, and moved and cut */
  const moved = mix([[0.5, N(0, 1)], [0.5, N(8, 1)]], { shift: 10, trunc: { lo: 10, hi: 19 } });
  const still = mix([[0.5, N(0, 1)], [0.5, N(8, 1)]], { trunc: { lo: 0, hi: 9 } });
  near('moved by 10 and cut: the mean', moved.stats().mean, still.stats().mean + 10, 1e-10);
  near('moved by 10 and cut: the entropy', moved.stats().entropy, still.stats().entropy, 1e-9);
  near('moved by 10 and cut: a quantile', moved.quantile(0.7), still.quantile(0.7) + 10, 1e-11);
  same('moved by 10 and cut: the bounds', [moved.truncated.lo, moved.truncated.hi], [10, 19]);
  near('moved by 10 and cut: the geometric mean', moved.stats().gm, Math.exp((() => { let s = 0; const n = 200000; for (let i = 0; i < n; i++) s += Math.log(moved.quantile((i + 0.5) / n)); return s / n; })()), 1e-8);

  /* with a part from data: the entropy against a fine sum, and in no time to speak of */
  const wave = Array.from({ length: 400 }, (_, i) => Math.sin(i * 12.9898) * 2 + ((i * 7919) % 101) / 40);
  for (const method of ['interpolated', 'kde', 'histogram']) {
    const spec = { family: 'empirical', method, data: wave, bw: 'silverman', bins: 'sturges' };
    /* where its density jumps, worked out here: the values, the edges of ten bins */
    const sorted = wave.slice().sort((x, y) => x - y);
    const jumps = method === 'interpolated' ? sorted : method === 'histogram' ? Array.from({ length: 11 }, (_, i) => sorted[0] + (sorted[399] - sorted[0]) * i / 10) : [];
    const t = process.cpuUsage();
    const D = mix([[0.4, spec], [0.6, N(0.5, 1.5)]]);
    const got = D.stats();
    const ms = process.cpuUsage(t);
    /* midpoints, two hundred between each two jumps and at least as many to a unit elsewhere */
    let e = 0;
    const cuts = [-12, ...jumps, 13];
    for (let j = 1; j < cuts.length; j++) {
      const w = cuts[j] - cuts[j - 1];
      const n = Math.ceil(200 + 2000 * w);
      for (let i = 0; i < n; i++) { const f = D.pdf(cuts[j - 1] + w * (i + 0.5) / n); if (f > 0) e -= f * Math.log(f) * w / n; }
    }
    near(`with data (${method}): the entropy`, got.entropy, e, 1e-6);
    const own = makeDistribution(spec).stats();
    near(`with data (${method}): the mean`, got.mean, 0.4 * own.mean + 0.6 * 0.5, 1e-12);
    check(`with data (${method}): under two seconds of a processor`, (ms.user + ms.system) / 1000 < 2000, `${(ms.user + ms.system) / 1000} ms`);
  }
  /* tied data are masses: the quantile stands on them, the entropy is undefined, and it is said */
  const tied = mix([[0.5, { family: 'empirical', method: 'interpolated', data: [1, 2, 2, 2, 3] }], [0.5, N(0, 1)]]);
  check('ties: said, and no entropy', /Tied values/.test(tied.note) && Number.isNaN(tied.stats().entropy));
  check('ties: the quantiles across the mass are the value', Math.abs(tied.quantile(tied.cdf(1.999999999) + 0.1) - 2) < 1e-8);
  near('ties: the mass from the left', tied.cdf(2) - tied.cdfLeft(2), 0.25, 1e-12);

  /* values that are no whole numbers: tables put together */
  const table = (rows) => ({ family: 'table', mode: 'pmf', rows });
  const T = mix([[1, table([[0.5, 0.2], [1.5, 0.8]])], [3, table([[1.5, 0.5], [2.5, 0.5]])]]);
  same('tables: the values', T.atoms()[0], [0.5, 1.5, 2.5]);
  [0.05, 0.575, 0.375].forEach((p, i) => near(`tables: probability ${i}`, T.atoms()[1][i], p, 1e-14));
  near('tables: the mean', T.stats().mean, 0.025 + 0.8625 + 0.9375, 1e-14);

  throws('continuous and discrete together are refused, by letter', () => mix([[1, N(0, 1)], [1, { family: 'poisson', params: { lambda: 3 } }]]), 'A continuous, B discrete');
  throws('no weight above zero', () => mix([[0, N(0, 1)]]), 'weight above zero');
  throws('no part at all', () => mixture([]), 'weight above zero');

  /* moments that are not there */
  const pareto = (alpha) => ({ family: 'pareto', params: { alpha, xm: 1 } });
  const st = (parts) => mix(parts).stats();
  check('a part with no variance', st([[1, N(0, 1)], [1, pareto(1.5)]]).variance === Infinity);
  check('a part with an infinite mean', st([[1, N(0, 1)], [1, pareto(0.8)]]).mean === Infinity);
  const heavy = st([[1, N(9, 1)], [1, pareto(3)]]);
  check('a part with an infinite third moment', heavy.skewness === Infinity && heavy.kurtosis === Infinity && Number.isFinite(heavy.variance), `${heavy.skewness} ${heavy.kurtosis}`);

  /* the draws: from the mixture, and none in the gap */
  for (const c2 of ref.mixtures) {
    const D = mix(c2.parts.map((p) => [p.w, { family: p.family, params: p.params }]));
    const { values, u } = drawSample(D, 'random', 4000, 11, 'C');
    const worst = Math.max(...Array.from(values, (x, i) => Math.abs(D.cdf(x) - u[i])));
    check(`draws, ${c2.name}: each at its own probability`, worst < 2e-6, worst);
  }
  const gap = drawSample(mix([[0.4, { family: 'uniform', params: { a: 0, b: 1 } }], [0.6, { family: 'uniform', params: { a: 5, b: 6 } }]]), 'lhs', 5000, 1, 'A').values;
  check('draws: none in the gap, and the share of each part', gap.every((x) => x <= 1 || x >= 5) && gap.filter((x) => x <= 1).length === 2000, gap.filter((x) => x <= 1).length);

  const halves = mix([[1, { family: 'uniform', params: { a: 0, b: 1 } }], [1, { family: 'uniform', params: { a: 10, b: 11 } }]]);
  same('over a gap the quantile is its lower end', [halves.quantile(0.5), halves.isf(0.5), halves.stats().median], [1, 1, 1]);
  near('  and just past it the upper', halves.quantile(0.5 + 1e-12), 10, 1e-9);

  /* the signature tells mixtures apart */
  const keyOf = (w, spec, letter = 'A') => specKey({ family: 'mixture', parts: [{ w, letter, spec }, { w: 1, letter: 'B', spec: N(0, 1) }] });
  check('the signature: the weights and the parts', new Set([keyOf(1, N(0, 1)), keyOf(2, N(0, 1)), keyOf(1, N(0, 2)), keyOf(1, { ...N(0, 1), shift: 1 })]).size === 4 && keyOf(1, N(0, 1)) === keyOf(1, N(0, 1)));
  const withData = (data) => ({ family: 'empirical', method: 'kde', data, bw: 'scott' });
  check('the signature: the data of a part', keyOf(1, withData([1, 2, 3])) !== keyOf(1, withData([1, 2, 4])));
}

/* ---- 5. rank correlations ------------------------------------------------------------------------ */

const C = await imp('correlate.js');
const { runMonteCarlo } = await imp('mc.js');
if (on(5)) {
  ref.ranks.forEach((c, i) => near(`ranks against SciPy's, ${i + 1}`, C.rankCorrelation(c.a, c.b), c.rho, 1e-12));
  same('equal values share the mean of their ranks', Array.from(C.ranks([3, 1, 3, 2, 3])), [4, 1, 4, 2, 4]);
  check('a list of one value has no correlation', Number.isNaN(C.rankCorrelation([1, 1, 1], [1, 2, 3])));

  /* the nearest correlation matrix: Higham's own example (2002, section 5) */
  const near3 = C.nearestCorrelation([[1, 1, 0], [1, 1, 1], [0, 1, 1]]);
  [[0, 1, 0.7607], [0, 2, 0.1573], [1, 2, 0.7607]].forEach(([i, j, v]) => near(`the nearest correlation matrix, ${i}${j}`, near3[i][j], v, 0, 1e-3));
  const fine = [[1, 0.3, -0.2], [0.3, 1, 0.5], [-0.2, 0.5, 1]];
  same('one that is a correlation matrix stays as it is', C.nearestCorrelation(fine), fine);

  /* the pairs, group by group */
  const g = C.groupsOf([{ a: 'C', b: 'A', r: 0.5 }, { a: 'B', b: 'E', r: 0.2 }, { a: 'C', b: 'D', r: -0.4 }]);
  same('letters tied together', g.map((x) => x.letters.join('')), ['ACD', 'BE']);
  same('nothing moved', g.map((x) => x.moved.length), [0, 0]);
  near('between two that are not in a pair: nothing', g[0].C[0][2], 0, 0, 0);
  const odd = C.groupsOf([{ a: 'A', b: 'B', r: 0.9 }, { a: 'B', b: 'C', r: 0.9 }, { a: 'A', b: 'C', r: -0.9 }])[0];
  check('pairs that contradict each other are said to be moved', odd.moved.length === 3 && odd.moved.every((m) => Math.abs(m.used) < 0.6), JSON.stringify(odd.moved));

  same('what each pair gets', g[0].pairs.map((p) => [p.a, p.b, p.asked, +p.used.toFixed(12)]), [['C', 'A', 0.5, 0.5], ['C', 'D', -0.4, -0.4]]);

  /* A pair without a number counts as 0, which can be what stands in the way: the numbers that let the others hold */
  const score = (r) => 2 * Math.sin(Math.PI * r / 6);
  const rank = (c) => (6 / Math.PI) * Math.asin(c / 2);
  const read = (t) => t.split(' ').map((w) => ({ a: w[0], b: w[1], r: Number(w.slice(2)) }));
  const fill = (t) => C.groupsOf(read(t)).flatMap((x) => (x.moved.length ? C.lettingHold(x) : [])).map((p) => p.a + p.b + p.r).join(' ');
  same('A with B and with C: B with C through A', fill('AB0.9 AC0.9'), `BC${+rank(score(0.9) ** 2).toFixed(2)}`);
  same('  against one of them', fill('AB0.9 AC-0.9'), `BC${+rank(-(score(0.9) ** 2)).toFixed(2)}`);
  same('a chain of four', fill('AB0.8 BC0.8 CD0.8'), `AC${+rank(score(0.8) ** 2).toFixed(2)} AD${+rank(score(0.8) ** 3).toFixed(2)} BD${+rank(score(0.8) ** 2).toFixed(2)}`);
  /* four in a ring: the largest determinant is where x² + x = 2 c² */
  const ring = `${+rank((Math.sqrt(1 + 8 * score(0.8) ** 2) - 1) / 2).toFixed(2)}`;
  same('a ring of four', fill('AB0.8 BC0.8 CD0.8 AD0.8'), `AC${ring} BD${ring}`);
  same('as strong as can be', [fill('AB1 AC1'), fill('AB1 AC-1')], ['BC1', 'BC-1']);
  same('pairs that contradict each other by themselves: nothing would', [fill('AB0.9 BC0.9 AC-0.9'), fill('AB0.9 BC0.9 AC-0.9 CD0.3'), fill('AB0.8 BC0.8 CD0.8 AD-0.9')], ['', '', '']);
  same('pairs that can all hold need nothing', fill('AB0.5 AC0.5 DE0.9'), '');
  /* matrices that are correlations, some of their pairs left out: there is always something */
  const { makeRng: rngOf, streamSeed: seedOf } = await imp('rng.js');
  let tried = 0; let helped = 0; let hold = 0;
  for (let i = 0; i < 300; i++) {
    const rng = rngOf(seedOf(i, 'c'));
    const k = 3 + (i % 4);
    const V = Array.from({ length: k }, () => { const v = Array.from({ length: 2 }, () => rng() - 0.5); const s = Math.hypot(...v, 0.1); return [...v, 0.1].map((x) => x / s); });
    const all = [];
    for (let a = 0; a < k; a++) for (let b = a + 1; b < k; b++) if (rng() < 0.6) all.push({ a: 'ABCDEF'[a], b: 'ABCDEF'[b], r: +rank(V[a].reduce((t, x, j) => t + x * V[b][j], 0) * 0.98).toFixed(4) });
    for (const x of C.groupsOf(all).filter((y) => y.moved.length)) {
      tried++;
      const more = C.lettingHold(x);
      if (more.length) helped++;
      if (!C.groupsOf([...x.pairs.map((p) => ({ a: p.a, b: p.b, r: p.asked })), ...more]).some((y) => y.moved.length)) hold++;
    }
  }
  check('three hundred sets with pairs left out: each is helped, and holds with the help', tried > 60 && helped === tried && hold === tried, `${tried} tried, ${helped} helped, ${hold} hold`);

  /* the rows as they are typed */
  const rows = [['A', 'B', '0,5'], ['B', 'A', '0.1'], ['A', 'A', '1'], ['A', 'Q', '1'], ['B', 'C', ''], ['B', 'C', '1.2'], ['B', 'C', 'x'], ['C', 'B', '−1']].map(([a, b, r]) => ({ a, b, r }));
  const typed = C.readPairs(rows, (l) => 'ABC'.includes(l));
  same('pairs as typed: those that can be had', typed.pairs, [{ a: 'A', b: 'B', r: 0.5 }, { a: 'C', b: 'B', r: -1 }]);
  same('  and what is wrong with the others', typed.why, ['', 'this pair is given above', 'choose two different ones', 'there is no distribution Q', 'give a number from −1 to 1', 'must be a number from −1 to 1', 'must be a number from −1 to 1', '']);
  const chain = read('AB0.5 BC0.5 DE0.5');
  same('the pairs an expression’s letters are tied by, through others too', [['A'], ['C'], ['E'], ['A', 'D'], ['F'], []].map((l) => C.pairsTouching(chain, l).length), [2, 2, 1, 3, 0, 0]);

  const pairs = [{ a: 'A', b: 'B', r: 0.8 }, { a: 'B', b: 'C', r: -0.5 }];
  for (const [scheme] of SCHEMES) {
    for (const n of [64, 2048]) {
      const own = Object.fromEntries('ABCD'.split('').map((l) => [l, uniforms(scheme, n, 5, l)]));
      const drawn = uniformsFor(scheme, n, 5, pairs);
      const got = Object.fromEntries('DCBA'.split('').map((l) => [l, drawn(l)]));
      const tag = `${scheme}, ${n} draws:`;
      for (const l of 'ABCD') {
        same(`${tag} ${l} has the values it had`, Array.from(got[l].u).sort((x, y) => x - y), Array.from(own[l].u).sort((x, y) => x - y));
        check(`${tag} each with its own complement (${l})`, got[l].u.every((u, i) => Math.abs(u + got[l].uc[i] - 1) < 1e-15));
      }
      check(`${tag} the first letter keeps its order`, got.A.u.every((u, i) => u === own.A.u[i]));
      check(`${tag} a letter in no pair is not touched`, got.D.u.every((u, i) => u === own.D.u[i]));
      const tol = n === 64 ? 0.05 : 0.006;
      near(`${tag} A with B`, C.rankCorrelation(got.A.u, got.B.u), 0.8, 0, tol);
      near(`${tag} B with C`, C.rankCorrelation(got.B.u, got.C.u), -0.5, 0, tol);
      near(`${tag} A with C, in no pair: near none`, C.rankCorrelation(got.A.u, got.C.u), 0, 0, tol);
    }
  }
  /* with the two that nearly fix it, B and C can only be between 0.9935 and 0.9963 */
  same('what would let pairs hold is given in as many digits as it takes', C.lettingHold({ letters: ['A', 'B', 'C'], pairs: [{ a: 'A', b: 'B', asked: 0.9999 }, { a: 'A', b: 'C', asked: 0.995 }] }), [{ a: 'B', b: 'C', r: 0.995 }]);
  const one = uniformsFor('random', 500, 2, [{ a: 'A', b: 'B', r: 1 }, { a: 'C', b: 'D', r: -1 }]);
  near('r = 1: one order', C.rankCorrelation(one('A').u, one('B').u), 1, 0, 1e-4);
  near('r = −1: the opposite order', C.rankCorrelation(one('C').u, one('D').u), -1, 0, 1e-4);
  check('no pairs: the draws as ever', uniformsFor('random', 50, 3, [])('A').u.every((u, i) => u === uniforms('random', 50, 3, 'A').u[i]) && uniformsFor('random', 50, 3)('B').u[7] === uniforms('random', 50, 3, 'B').u[7]);
  check('two draws in a pair do not fail', uniformsFor('random', 2, 3, pairs)('C').u.length === 2 && uniformsFor('random', 1, 3, pairs)('C').u.length === 1);

  /* through the page's jobs: a sum's spread grows with the correlation as its formula says */
  const specs = { A: N(0, 1), B: N(0, 2) };
  const sd = (v) => { const m = v.reduce((a, b) => a + b, 0) / v.length; return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length); };
  for (const r of [-0.9, 0, 0.6]) {
    const run = runMonteCarlo(specs, 'A + B', 20000, 1, 'lhs', r ? [{ a: 'A', b: 'B', r }] : []);
    near(`A + B with a rank correlation of ${r}: the SD`, sd(run.values), Math.sqrt(5 + 4 * 2 * Math.sin(Math.PI * r / 6)), 0.01);
  }
  const eff = runMonteCarlo({ A: N(0, 3), B: N(0, 1), C: N(0, 1) }, 'A + B - 0*C', 20000, 1).inputs;
  same('which input matters: by letter', eff.map((x) => x.letter), ['A', 'B', 'C']);
  /* Spearman's of a normal pair with Pearson's rho */
  const spear = (rho) => (6 / Math.PI) * Math.asin(rho / 2);
  near('the one with the widest spread', eff[0].rho, spear(3 / Math.sqrt(10)), 0, 0.01);
  near('the other', eff[1].rho, spear(1 / Math.sqrt(10)), 0, 0.02);
  near('one that does not', eff[2].rho, 0, 0, 0.02);
  same('one letter alone is itself', runMonteCarlo({ A: N(0, 1) }, 'A', 100, 1).inputs, [{ letter: 'A', rho: 1 }]);
  check('and its draws are its draws', runMonteCarlo({ A: N(0, 1) }, 'A', 100, 1).values.every((v, i) => v === drawSample(makeDistribution(N(0, 1)), 'random', 100, 1, 'A').values[i]));
  check('results that are no numbers are left out of it', close(runMonteCarlo({ A: N(0, 1) }, 'sqrt(A)', 4000, 1).inputs[0].rho, 1, 1e-12));
  const job = (p) => sampleJob({ items: ['A', 'B', 'D'].map((l) => ({ key: l, letter: l, spec: N(0, 1) })), n: 3000, scheme: 'sobol', seed: 4, pairs: p }).columns;
  near('the Sample tab’s draws', C.rankCorrelation(job(pairs)[0].values, job(pairs)[1].values), 0.8, 0, 0.005);
  same('which do not change a summary', job(pairs).map((c) => c.summary), job([]).map((c) => c.summary));
  check('the draws at uniforms', drawAt(makeDistribution(N(0, 1)), { u: Float64Array.of(0.5), uc: Float64Array.of(0.5) }).values[0] === 0);
}

/* ---- 6. fits to percentiles ------------------------------------------------------------------------- */

const { pointFitJob, whyNotPoints, pointFamilies } = await imp('pointfit.js');
const { runJobHere } = await imp('jobs.js');
if (on(6)) {
  for (const c of ref.points) {
    const rows = c.p.map((p, i) => [p, c.x[i]]);
    const out = pointFitJob({ rows: rows.slice().reverse() });
    same(`${c.name}: the percentiles in order`, out.points, rows);
    const ok = out.results.filter((r) => !r.why);
    check(`${c.name}: nearest first`, ok.every((r, i) => i === 0 || r.rms >= ok[i - 1].rms - 1e-6));
    check(`${c.name}: every family there once`, new Set(out.results.map((r) => r.family)).size === out.results.length && out.results.length === pointFamilies().length);
    for (const [fam, want] of Object.entries(c.fits)) {
      const r = ok.find((x) => x.family === fam);
      if (!r) { check(`${c.name}: ${fam} fitted`, false); continue; }
      check(`${c.name}: ${fam} as near as SciPy’s`, r.rms <= want.rms * (1 + 1e-6) + 1e-12, `${r.rms} vs ${want.rms}`);
      near(`${c.name}: ${fam} the same distance`, r.rms, want.rms, 1e-5);
      const D = makeDistribution({ family: fam, params: r.params });
      c.x.forEach((x, i) => near(`${c.name}: ${fam} at ${x}`, D.cdf(x), want.cdf[i], 0, 2e-5));
      const far = c.x.map((x, i) => D.cdf(x) - c.p[i] / 100);
      near(`${c.name}: ${fam}, the distance is what it says`, Math.sqrt(far.reduce((a, b) => a + b * b, 0) / far.length), r.rms, 1e-9, 1e-12);
      near(`${c.name}: ${fam}, the worst`, Math.max(...far.map(Math.abs)), r.worst, 1e-9, 1e-12);
      far.forEach((v, i) => near(`${c.name}: ${fam}, off by, at ${c.x[i]}`, r.at[i], v, 1e-9, 1e-12));
    }
  }
  /* every family finds a member of its own again */
  for (const fam of pointFamilies()) {
    const D = makeDistribution({ family: fam.id, params: fam.defaults });
    const rows = [5, 20, 40, 60, 80, 95].map((p) => [p, D.quantile(p / 100)]);
    if (rows.some((r, i) => i && !(r[1] > rows[i - 1][1]))) continue;
    const [r] = pointFitJob({ rows, families: [fam.id] }).results;
    check(`${fam.id}: found again from its own percentiles`, !r.why && r.rms < 2e-6, r.why || r.rms);
  }
  const two = pointFitJob({ rows: [[5, 1], [95, 9]] }).results;
  check('two percentiles fix two parameters', two.filter((r) => !r.why && r.k === 2).filter((r) => r.rms < 1e-6).length >= 6);
  check('and are too few for three', two.filter((r) => /at least 3 percentiles/.test(r.why)).length >= 3);
  const neg = pointFitJob({ rows: [[5, -1], [50, 1], [95, 9]] }).results;
  check('a value below zero: said of the families above it', neg.find((r) => r.family === 'gamma').why === 'lies above 0 only' && neg.find((r) => r.family === 'beta').why === 'lies between 0 and 1 only');
  check('of two as near, the one with fewer parameters first', (() => { const r = pointFitJob({ rows: [2, 10, 50, 90, 98].map((p) => [p, makeDistribution(N(3, 2)).quantile(p / 100)]) }).results; return r[0].family === 'normal' && r[0].rms < 1e-9; })());
  /* three that several families pass through: which of them by how little is rounding, and does not rank them */
  const through = pointFitJob({ rows: [5, 50, 95].map((p) => [p, makeDistribution({ family: 'lognormal', params: { mu: 2, sigma: 0.7 } }).quantile(p / 100)]) }).results.filter((r) => !r.why && r.rms < 1e-6);
  check('those that pass through every percentile: the fewest parameters first', through.length >= 5 && through[0].k === 2 && through.every((r, i) => i === 0 || r.k >= through[i - 1].k), through.map((r) => `${r.family} ${r.k}`).join(', '));
  const t = pointFitJob({ rows: [[5, 2], [50, 10], [95, 40]], families: ['studentt'] }).results[0];
  check('a t distribution of no less than one degree of freedom', !!t && !t.why && t.params.nu >= 1 && t.params.nu < 1.001, JSON.stringify(t && (t.why || t.params)));
  check('a count takes no part', !pointFamilies().some((f) => f.kind !== 'continuous'));
  for (const [rows, words] of [
    [[], 'at least two'], [[[5, 1]], 'at least two'], [[[0, 1], [50, 2]], 'between 0 and 100'], [[[5, 1], [100, 2]], 'between 0 and 100'],
    [[[5, 1], [5, 2]], 'given twice'], [[[5, 2], [50, 2]], 'must rise'], [[[95, 1], [5, 3]], 'must rise'], [[[NaN, 1], [5, 3]], 'between 0 and 100'],
  ]) { check(`refused: ${JSON.stringify(rows)}`, whyNotPoints(rows).includes(words), whyNotPoints(rows)); throws('and by the job', () => pointFitJob({ rows }), words); }
  check('nothing to refuse', whyNotPoints([[95, 3], [5, 1]]) === '');
  let told = 0;
  same('the worker’s job is the same', runJobHere('points', { rows: [[5, 1], [95, 9]], families: ['normal', 'gamma'] }, () => { told++; }), pointFitJob({ rows: [[5, 1], [95, 9]], families: ['normal', 'gamma'] }));
  check('and tells how far it has come', told === 3, told);
}

/* ---- 7. the parametric bootstrap ------------------------------------------------------------------------ */

const { bootstrapFit, BOOT_MIN, BOOT_MAX, BAND_AT, LISTED } = await imp('bootstrap.js');
const { describeSample } = await imp('kit.js');
const { fitFamily } = await imp('fit.js');
const { familyById } = await imp('families.js');
if (on(7)) {
  const O = makeDistribution(N(0, 1));
  const scores = (n) => Array.from({ length: n }, (_, i) => O.quantile((i + 0.5) / n));
  const run = (family, values, more = {}) => bootstrapFit({ family, method: 'mle', values, samples: 4999, seed: 1, ...more });

  /* A sample bent until a test's statistic, in the form its table is for,
     is the table's value at a level: the bootstrap's p-value is the level.
     The normal's by K-S (Lilliefors; Stephens 1974) and A² (Stephens; the
     p-value's formula of D'Agostino and Stephens 1986), and the
     exponential's by K-S. */
  const bend = (make, stat, want) => {
    let a = 0; let b = 3;
    for (let i = 0; i < 60; i++) { const m = (a + b) / 2; if (stat(make(m)) < want) a = m; else b = m; }
    return make((a + b) / 2);
  };
  const sdN1 = (v) => { const m = v.reduce((x, y) => x + y, 0) / v.length; return Math.sqrt(v.reduce((x, y) => x + (y - m) ** 2, 0) / (v.length - 1)); };
  const atNormal = (v) => makeDistribution(N(v.reduce((x, y) => x + y, 0) / v.length, sdN1(v)));
  const n = 50;
  const skewed = (c) => scores(n).map((z) => (c < 1e-9 ? z : Math.expm1(c * z) / c));
  /* the tables are for the SD with n − 1, the maximum-likelihood fit has n: a hair apart at 50 */
  const adStar = (v) => { const D = atNormal(v); const s = v.slice().sort((x, y) => x - y); let t = 0; for (let i = 0; i < n; i++) t += (2 * i + 1) * (D.logcdf(s[i]) + D.logsf(s[n - 1 - i])); return (-n - t / n) * (1 + 0.75 / n + 2.25 / (n * n)); };
  const ksStar = (v) => ksDistance(atNormal(v), v.slice().sort((x, y) => x - y)) * (Math.sqrt(n) - 0.01 + 0.85 / Math.sqrt(n));
  const adP = (a) => (a < 0.34 ? 1 - Math.exp(-8.318 + 42.796 * a - 59.938 * a * a) : a < 0.6 ? Math.exp(0.9177 - 4.279 * a - 1.38 * a * a) : Math.exp(1.2937 - 5.709 * a + 0.0186 * a * a));
  /* the same by drawing normal samples here, with the statistic worked out
     from its formula and the SD by n, as maximum likelihood has it */
  const { normCdf } = await imp('special.js');
  const { makeRng, streamSeed } = await imp('rng.js');
  const a2 = (v) => {
    const m = v.reduce((x, y) => x + y, 0) / n;
    const sd = Math.sqrt(v.reduce((x, y) => x + (y - m) ** 2, 0) / n);
    const z = v.map((x) => (x - m) / sd).sort((x, y) => x - y);
    let t = 0;
    for (let i = 0; i < n; i++) t += (2 * i + 1) * (Math.log(normCdf(z[i])) + Math.log(normCdf(-z[n - 1 - i])));
    return -n - t / n;
  };
  const rng = makeRng(streamSeed(3, 'x'));
  const drawn = Float64Array.from({ length: 20000 }, () => a2(Array.from({ length: n }, () => { const u = rng(); return O.at(u, 1 - u); })));
  for (const a of [0.3, 0.5, 0.752, 1.035]) {
    const v = bend(skewed, adStar, a);
    const out = run('normal', v);
    const p = drawn.filter((x) => x >= a2(v)).length / drawn.length;
    /* four standard errors of the two shares */
    near(`normal, A*² = ${a}: the p-value drawn here`, out.p.ad, p, 0, 4 * Math.sqrt(p * (1 - p) * (1 / 4999 + 1 / 20000)));
    /* the table is a formula fitted to the SD by n − 1: within a sixth of it */
    near(`normal, A*² = ${a}: the p-value of its table`, out.p.ad, adP(a), 0.15, 0.01);
    check(`normal, A*² = ${a}: the table for a fixed distribution says far more`, out.fit.adP > 2 * out.p.ad || out.fit.adP > 0.8, `${out.fit.adP} vs ${out.p.ad}`);
  }
  for (const [d, level] of [[0.819, 0.10], [0.895, 0.05], [1.035, 0.01]]) near(`normal, K–S at ${100 * level} % of Lilliefors’ table`, run('normal', bend(skewed, ksStar, d)).p.ks, level, 0.12, 0.004);
  const expo = (c) => Array.from({ length: n }, (_, i) => (-Math.log(1 - (i + 0.5) / n)) ** (1 + c));
  const expStar = (v) => { const m = v.reduce((x, y) => x + y, 0) / n; const D = makeDistribution({ family: 'exponential', params: { lambda: 1 / m } }); return (ksDistance(D, v.slice().sort((x, y) => x - y)) - 0.2 / n) * (Math.sqrt(n) + 0.26 + 0.5 / Math.sqrt(n)); };
  near('exponential, K–S at 5 % of Stephens’ table', run('exponential', bend(expo, expStar, 1.094)).p.ks, 0.05, 0.12, 0.004);

  /* the intervals: a normal's mean and SD have their distributions by formula */
  const v = scores(30).map((z) => 10 + 2 * z);
  const out = run('normal', v, { samples: 9999 });
  const { mu, sigma } = out.fit.params;
  const chi = makeDistribution({ family: 'chisquare', params: { k: 29 } });
  near('the mean: its standard error', out.params.mu.se, sigma / Math.sqrt(30), 0.02);
  near('the mean: from', out.params.mu.lo, mu - 1.959964 * sigma / Math.sqrt(30), 0, 0.03);
  near('the mean: to', out.params.mu.hi, mu + 1.959964 * sigma / Math.sqrt(30), 0, 0.03);
  near('the SD: from', out.params.sigma.lo, sigma * Math.sqrt(chi.quantile(0.025) / 30), 0.015);
  near('the SD: to', out.params.sigma.hi, sigma * Math.sqrt(chi.quantile(0.975) / 30), 0.015);
  near('the median is the mean, and so is its interval', out.percentiles.find((q) => q.p === 50).lo, out.params.mu.lo, 1e-9);
  same('the percentiles listed', out.percentiles.map((q) => q.p), LISTED);
  same('the band’s places', out.band.map((b) => b.p), BAND_AT);
  for (const q of out.percentiles) {
    const b = out.band.find((x) => x.p === q.p / 100);
    check(`the ${q.p} % value lies in its interval, which is the band’s`, q.lo < q.estimate && q.estimate < q.hi && b.lo === q.lo && b.hi === q.hi);
  }
  near('a percentile’s estimate', out.percentiles[3].estimate, mu + 1.6448536269514722 * sigma, 1e-12);
  const direct = fitFamily(familyById('normal'), describeSample(v), 'mle', {});
  same('the fit is the Fit tab’s', [out.fit.params, out.fit.ks, out.fit.ad, out.fit.ksP], [direct.params, direct.ks, direct.ad, direct.ksP]);
  check('done, all of them', out.done === 9999 && out.failed === 0 && out.n === 30);
  same('a seed is a run', run('normal', v, { samples: 199 }), run('normal', v, { samples: 199 }));
  check('and another seed another', run('normal', v, { samples: 199 }).params.mu.lo !== run('normal', v, { samples: 199, seed: 2 }).params.mu.lo);

  /* data that do come from the family: the p-values are spread evenly, those of the table are not */
  const ps = []; const table = [];
  for (let i = 0; i < 120; i++) {
    const x = drawSample(makeDistribution({ family: 'exponential', params: { lambda: 0.3 } }), 'random', 25, i, 'A').values;
    const b = bootstrapFit({ family: 'exponential', method: 'mle', values: Array.from(x), samples: 99, seed: i });
    ps.push(b.p.ks); table.push(b.fit.ksP);
  }
  const even = ksPValue(ksDistance({ kind: 'continuous', cdf: (u) => Math.min(1, Math.max(0, u)) }, Float64Array.from(ps).sort()), ps.length);
  check('from the family itself: the p-values are uniform', even > 0.02, even);
  check('and the table’s crowd at the top', table.filter((p) => p > 0.5).length > 85 && ps.filter((p) => p > 0.5).length < 75, `${table.filter((p) => p > 0.5).length}, ${ps.filter((p) => p > 0.5).length}`);

  /* counts, with the chi-square; the method of moments; a fit whose ends are the data's */
  const counts = Array.from(drawSample(makeDistribution({ family: 'poisson', params: { lambda: 6 } }), 'random', 200, 3, 'A').values);
  const P = run('poisson', counts, { samples: 999 });
  check('counts: K–S and the chi-square, and no A²', P.p.ks > 0.02 && P.p.chi2 > 0.02 && Number.isNaN(P.p.ad) && P.p.chi2 <= 1);
  near('counts: the chi-square’s own p-value is about right', P.p.chi2, P.fit.chi2p, 0, 0.12);
  const wide = Array.from(counts, (k) => Math.round(k * 1.6));
  check('counts of another kind: refused by both', (() => { const w = run('poisson', wide, { samples: 999 }); return w.p.ks < 0.01 && w.p.chi2 < 0.01; })());
  check('by the method of moments', run('gamma', v, { method: 'mom', samples: 199 }).params.k.lo > 0);
  same('a p-value is never 0: at the least one of the samples and the data themselves', run('normal', expo(1.5), { samples: 199 }).p.ad, 1 / 200);
  const U = run('uniform', v, { samples: 499 });
  check('a uniform, whose ends are the data’s', U.p.ks > 0 && U.p.ks <= 1 && U.p.ad > 0 && U.params.a.lo >= U.fit.params.a, JSON.stringify([U.p, U.params.a]));
  check('a binomial with its trials given', run('binomial', counts, { samples: 199, trials: 20 }).fit.params.n === 20);

  throws('a family there is none of', () => run('nothing', v), 'Unknown family');
  throws('one that cannot have the data', () => run('lognormal', [-1, 2, 3, 4, 5, 6]), 'lognormal');
  for (const samples of [BOOT_MIN - 1, BOOT_MAX + 1, 100.5, NaN]) throws(`${samples} samples`, () => run('normal', v, { samples }), 'whole number from');
  throws('more draws than one run may take', () => run('normal', new Array(6000).fill(0).map((_, i) => i), { samples: 9999 }), 'draws one run may take');
  let told = 0;
  runJobHere('bootstrap', { family: 'normal', method: 'mle', values: v, samples: 999, seed: 1 }, () => { told++; });
  check('the worker’s job tells how far it has come, and not a thousand times', told > 100 && told < 250, told);
  throws('a job there is none of', () => runJobHere('other', {}), 'Unknown job');
}

/* ---- 8. a distribution as Kompartment writes it --------------------------------------------------------- */

const { kompartmentText, oneLine } = await imp('code.js');
if (on(8)) {
  /* read by Kompartment's own reader, and its percentiles by its own quantile function; only this section needs them */
  const K = (file) => import(file);
  const { parsePDF, complete, pdfProblems, formatPDF } = await K('../../kompartment/src/domain/pdf.js');
  const { valueAtProbability } = await K('../../kompartment/src/domain/sample.js');
  const text = (spec) => { const D = makeDistribution(spec); return kompartmentText({ spec, D, mc: null }); };
  const own = {
    normal: 'norm', uniform: 'unif', triangular: 'triang', dtriangular: 'dtriang', lognormal: 'Logn4',
    loguniform: 'logu', logtriangular: 'logt', logdtriangular: 'logdt',
  };
  const moves = ['normal', 'uniform', 'triangular', 'dtriangular'];
  for (const fam of FAMILIES) {
    const spec = { family: fam.id, params: fam.defaults };
    if (!own[fam.id]) { check(`${fam.id}: not in Kompartment`, text(spec).why === `Kompartment has no ${fam.label} distribution`, JSON.stringify(text(spec))); continue; }
    const D = makeDistribution(spec);
    const at = (u) => D.quantile(u);
    for (const [what, more] of [
      ['as it is', {}], ['between two values', { trunc: { lo: at(0.1), hi: at(0.8) } }], ['above a value', { trunc: { lo: at(0.6), hi: null } }],
      ['between percentiles', { trunc: { by: 'p', lo: 0.05, hi: 0.95 } }], ['below a percentile', { trunc: { by: 'p', lo: null, hi: 0.3 } }],
      ['moved', { shift: 2.5 }], ['moved and cut', { shift: 2.5, trunc: { lo: at(0.2) + 2.5, hi: at(0.9) + 2.5 } }],
    ]) {
      const s = { ...spec, ...more };
      const got = text(s);
      if (more.shift && !moves.includes(fam.id)) { check(`${fam.id}, ${what}: refused`, /no shift/.test(got.why)); continue; }
      const read = parsePDF(got.text);
      check(`${fam.id}, ${what}: read as its kind`, read && read.kind === own[fam.id] && complete(read) && !pdfProblems(read).length, `${got.text || got.why} ${read && JSON.stringify(pdfProblems(read))}`);
      if (!read) continue;
      const E = makeDistribution(s);
      const off = [0.001, 0.05, 0.3, 0.5, 0.77, 0.99].map((u) => Math.abs(valueAtProbability(read, u) - E.quantile(u)) / E.stats().sd);
      check(`${fam.id}, ${what}: the same percentiles`, Math.max(...off) < 1e-6, `${got.text}: ${off}`);
      check(`${fam.id}, ${what}: spelled as Kompartment spells it`, parsePDF(formatPDF(read)) && JSON.stringify(parsePDF(formatPDF(read))) === JSON.stringify(read), formatPDF(read));
    }
  }
  const E = { family: 'empirical', method: 'ecdf', data: [1, 2, 3] };
  check('from data: refused', /made from data/.test(text(E).why));
  check('Monte Carlo: refused', /Monte Carlo/.test(kompartmentText({ spec: E, D: makeDistribution(E), mc: { expr: 'A' } }).why));
  check('a table: refused', /from a table/.test(text({ family: 'table', mode: 'pmf', rows: [[0, 1], [1, 2]] }).why));
  check('a mixture: refused', /no mixture/.test(text({ family: 'mixture', parts: [{ w: 1, letter: 'A', spec: N(0, 1) }, { w: 1, letter: 'B', spec: N(3, 1) }] }).why));
  check('a median past the largest number: refused', /too large/.test(text({ family: 'lognormal', params: { mu: 800, sigma: 1 } }).why));
  same('a name on one line', oneLine('  a\nb\r\n\u2028c\u0000d\u0085e  '), 'a b c d e');
  same('and not a long one', oneLine('x'.repeat(500)).length, 160);
}

/* ---- 9. the small rules ---------------------------------------------------------------------------------- */

const { stepped } = await imp('keys.js');
const F = await imp('format.js');
const { search, found, folded, wordsOf } = await imp('helpfind.js');
const { probBetween } = await imp('calcmath.js');
const { marksOf, LIGHT } = await imp('chart.js');
if (on(9)) {
  /* a number's last figure up or down */
  for (const [text, by, want] of [
    ['10', 1, '11'], ['9', 1, '10'], ['10', -1, '9'], ['0', -1, '-1'], ['-1', 1, '0'], ['-1', 2, '1'], ['1', -10, '-9'],
    ['0.25', 1, '0.26'], ['0.99', 1, '1.00'], ['1.0', -1, '0.9'], ['0.0', -1, '-0.1'], ['-0.1', 1, '0.0'], ['.5', 1, '0.6'], ['5.', 1, '6'],
    ['2,5', 1, '2,6'], ['1.5e-3', 1, '1.6e-3'], ['1E6', -1, '0E6'], ['−3', 1, '-2'], ['+4', 1, '5'], [' 7 ', 1, '8'], ['007', 1, '8'],
    ['0.30000000000000004', 1, '0.30000000000000005'], ['123456789012345678901', 1, '123456789012345678902'], ['0.25', 10, '0.35'],
    ['', 1, null], ['x', 1, null], ['1 2', 1, null], ['.', 1, null], ['-', 1, null], ['1e', 1, null], ['inf', 1, null], [null, 1, null],
  ]) same(`${JSON.stringify(text)} by ${by}`, stepped(text, by), want);

  /* whether commas are decimal marks */
  for (const [text, want] of [
    ['1,5 2,25', true], ['1,5\n2,5\n3', true], ['0,1;0,2', true], ['-1,5 2', true], ['1,5e-3', true], ['−2,5', true],
    ['1, 2, 3', false], ['1,2,3', false], ['1.5, 2.5', false], ['1,5 2.5', false], ['1 2 3', false], ['', false], ['a,b', false], ['1,', false], [null, false],
  ]) check(`commas in ${JSON.stringify(text)}: ${want ? '' : 'not '}decimal marks`, F.looksDecimalComma(text) === want);
  {
    /* a mark at 100, 100: over it, or where nothing else is, in the order the word would have them */
    const { placeWords } = await imp('chart.js');
    const word = (x, y, places = ['top center', 'bottom right', 'bottom left']) => ({ x, y, text: 'mean', places });
    const at = (...others) => placeWords([word(100, 100)], [{ x: 100, y: 100 }, ...others], 900)[0];
    same('a word over its mark', at(), 'top center');
    same('  under it, where another mark is over it', at({ x: 103, y: 92 }), 'bottom right');
    same('  on the other side, where one is there too', at({ x: 103, y: 92 }, { x: 112, y: 110 }), 'bottom left');
    same('  where it would be best, when there is no room anywhere', at({ x: 103, y: 92 }, { x: 112, y: 110 }, { x: 88, y: 110 }), 'top center');
    same('  a mark further off is in nobody’s way', at({ x: 100, y: 70 }, { x: 140, y: 95 }), 'top center');
    same('three words at one mark', placeWords([1, 2, 3].map(() => word(100, 100)), [{ x: 100, y: 100 }], 900), ['top center', 'bottom right', 'bottom left']);
    same('none past the edges of the chart', [placeWords([word(5, 100, ['top left', 'bottom right'])], [], 900)[0], placeWords([word(895, 100, ['top right', 'bottom left'])], [], 900)[0]], ['bottom right', 'bottom left']);
  }
  same('how long a job took', [0, 40.4, 999.4, 999.6, 2345, 61000].map(F.fmtTook), ['1 ms', '40 ms', '999 ms', '1.0 s', '2.3 s', '61.0 s']);
  same('read as they are said to be', [F.parseNumberList('1,5 2,25', true).values, F.parseNumberList('1,5 2,25', false).values], [[1.5, 2.25], [1, 5, 2, 25]]);

  /* P(a <= X <= b), both ends with what they hold */
  const normal = makeDistribution(N(0, 1));
  const poisson = makeDistribution({ family: 'poisson', params: { lambda: 3 } });
  const data = makeDistribution({ family: 'empirical', method: 'ecdf', data: [1, 2, 2, 5] });
  const pois = (k) => Math.exp(-3) * 3 ** k / [1, 1, 2, 6, 24, 120][k];
  near('normal, within one SD', probBetween(normal, -1, 1), 0.6826894921370859, 1e-14);
  near('normal, far in the upper tail', probBetween(normal, 10, 11), 7.61985302416047e-24 - 1.9106595744986828e-28, 1e-10);
  near('normal, far in the lower tail', probBetween(normal, -11, -10), 7.61985302416047e-24 - 1.9106595744986828e-28, 1e-10);
  near('normal, no lower end', probBetween(normal, -Infinity, 0), 0.5, 1e-15);
  near('normal, no upper end', probBetween(normal, 2, Infinity), 0.022750131948179212, 1e-13);
  near('Poisson, 2 to 4, both of them in', probBetween(poisson, 2, 4), pois(2) + pois(3) + pois(4), 1e-13);
  near('Poisson, one value', probBetween(poisson, 5, 5), pois(5), 1e-12);
  near('Poisson, from 2 up', probBetween(poisson, 2, Infinity), 1 - pois(0) - pois(1), 1e-13);
  same('data, 2 to 5 and 2 alone and between two values', [probBetween(data, 2, 5), probBetween(data, 2, 2), probBetween(data, 3, 4)], [0.75, 0.5, 0]);
  same('the ends the wrong way round, all, and an end that is no number', [probBetween(normal, 1, -1), probBetween(normal, -Infinity, Infinity), probBetween(normal, NaN, 1)], [0, 1, 0]);

  /* the marks */
  const gamma = makeDistribution({ family: 'gamma', params: { k: 3, theta: 2 } });
  same('all the marks, in the order of x', marksOf(gamma, { mean: true, median: true, mode: true, pcts: [95, 5] }).map((m) => m.label), ['P5', 'mode', 'median', 'mean', 'P95']);
  near('the mode of a gamma', marksOf(gamma, { mode: true })[0].x, 4, 1e-12);
  near('a high percentile is the tail’s', marksOf(gamma, { pcts: [99.9] })[0].x, gamma.isf(0.001), 1e-9);
  same('what a distribution does not have is not marked', marksOf(makeDistribution({ family: 'cauchy', params: { x0: 1, gamma: 2 } }), { mean: true, median: true, pcts: [] }).map((m) => m.label), ['median']);
  same('none asked for', marksOf(gamma, { pcts: [] }), []);

  /* searching the Help */
  const blocks = [
    ['Weibull', 'Weibull', 1], ['Weibull', 'Waiting times and strengths.', 0], ['Weibull', 'k: shape, a number above 0; λ: scale', 0],
    ['Rank correlations', 'Rank correlations', 1], ['Rank correlations', 'A rank correlation is asked for between them, in the box above the table.', 0],
    ['Samples', 'Samples', 1], ['Samples', 'Each correlation is of ranks; the rank-size “rule” is not. CO₂ in Größe, naïve.', 0], ['Samples', 'The shape of a sample', 0],
  ].map(([title, text, heading]) => ({ title, text, heading: !!heading }));
  const hits = (q, most) => search(blocks, q, most).hits.map((h) => h.index);
  same('part of a word, the headings first', hits('correl'), [3, 4, 6]);
  same('several words in any order', hits('rank between'), [4]);
  same('one of them in the heading over it', hits('weibull shape'), [2]);
  same('  after those with all of them in their own text', hits('samples shape'), [7]);
  same('  and those before', hits('rank correlation'), [3, 4, 6]);
  same('a heading with the word before the places above it', search([['A', 'needles', 0], ['A', 'a needle', 0], ['Needle', 'Needle', 1]].map(([title, text, heading]) => ({ title, text, heading: !!heading })), 'needle').hits.map((h) => h.index), [2, 0, 1]);
  same('  not where every one is in the heading alone', hits('weibull weibull'), [0]);
  same('a phrase as it stands', hits('"rank correlation"'), [3, 4]);
  same('capitals, accents, small digits and quotation marks', [hits('co2'), hits('NAIVE'), hits('grosse'), hits('große'), hits('"rule"')], [[6], [6], [], [6], [6]]);
  same('nothing, and nothing asked for', [hits('zebra'), hits(''), hits('  '), hits('weibull zebra')], [[], [], [], []]);
  same('so many listed, all counted', [hits('a', 2).length, search(blocks, 'a', 2).total > 2], [2, true]);
  same('the words of what is typed', wordsOf(' Weibull  “two words” x'), ['weibull', 'two words', 'x']);
  const line = search(blocks, 'box table').hits[0].line;
  same('the line of a place, its words marked', [line.map(([t]) => t).join(''), line.filter(([, on]) => on).map(([t]) => t)], ['… is asked for between them, in the box above the table.', ['box', 'table']]);
  const long = search([{ title: 'T', text: `${'word '.repeat(60)}needle ${'more '.repeat(60)}`, heading: false }], 'needle').hits[0].line.map(([t]) => t).join('');
  check('a long one is cut about the word', long.length < 130 && long.startsWith('… word') && long.endsWith(' …') && long.includes('needle'), long);
  same('where the words stand in the original', found('Größe — CO₂', ['co2']), [[8, 11]]);
  same('  one within another is one', found('correlations', ['correl', 'correlation']), [[0, 11]]);
  same('  and nowhere', found('abc', ['abc', 'd']), null);
  check('a folded text knows where each of its characters was', (() => { const f = folded('a\u00a0\n  B’s ½'); return f.text === 'a b\'s 1⁄2' && f.at.length === f.text.length + 1; })(), folded('a\u00a0\n  B’s ½').text);

  /* a picture is drawn in the light theme's colours, whatever the page has: the style sheets' */
  const css = (...file) => fs.readFileSync(path.join(HERE, ...file), 'utf8');
  const first = (text, name) => (new RegExp(`${name}:\\s*(#[0-9a-f]{6})`).exec(text) || [])[1];
  const own = css('..', 'css', 'distributions.css');
  const site = css('..', '..', 'resources', 'css', 'kvot.css');
  same('the curves’ light colours are the style sheet’s', LIGHT.series, LIGHT.series.map((_, i) => first(own, `--ds-c${i + 1}`)));
  same('and the rest', [LIGHT.data, LIGHT.bg, LIGHT.text, LIGHT.text2, LIGHT.muted, LIGHT.grid], [first(own, '--ds-data'), ...['--bg-primary', '--text-primary', '--text-secondary', '--text-muted', '--border-color'].map((n) => first(site, n))]);
}

/* ---- 10. expectations, and the Calculate tab's mathematics ------------------------------------------------ */

const { tailStats, compare, compareEffort, COMPARE_LONG, shortestInterval } = await imp('calcmath.js');
const { expectation, tabulated } = await imp('expect.js');
const { integrate01Vec, integrateCutsVec } = await imp('numeric.js');
const { betaInc, betaIncInv, lbeta } = await imp('special.js');
if (on(10)) {
  const make = makeDistribution;
  const U = (a, b) => ({ family: 'uniform', params: { a, b } });
  const steps = (rows) => ({ family: 'table', mode: 'cdf', rows });
  const given = (method, data, more = {}) => ({ family: 'empirical', method, data, ...more });
  const Phi = (z) => make(N(0, 1)).cdf(z);
  const phi = (z) => Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI);

  /* A distribution made of pieces [a, b, p], uniform on each, with a = b for a
     value by itself: the integral of f over the part in (lo, hi], f(x, y)
     being its mean over [x, y]. */
  const over = (pieces, f, lo = -Infinity, hi = Infinity) => pieces.reduce((s, [a, b, p]) => {
    if (a === b) return a > lo && a <= hi ? s + p * f(a, a) : s;
    const x = Math.max(a, lo);
    const y = Math.min(b, hi);
    return y > x ? s + p * (y - x) / (b - a) * f(x, y) : s;
  }, 0);
  const power = (k, c = 0) => (x, y) => { let s = 0; for (let i = 0; i <= k; i++) s += (x - c) ** i * (y - c) ** (k - i); return s / (k + 1); };
  const logs = (x, y) => (x === y ? Math.log(x) : (y * Math.log(y) - (x > 0 ? x * Math.log(x) : 0)) / (y - x) - 1);
  const one = () => 1;
  /* data joined by lines: (n - 1) pieces of the same probability */
  const joined = (sorted) => sorted.slice(1).map((b, i) => [sorted[i], b, 1 / (sorted.length - 1)]);
  let seed = 7;
  const next = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const many = Array.from({ length: 3000 }, () => Math.exp(next() + next() + next())).sort((x, y) => x - y);
  const gap = [1, 2, 2, 3, 40, 41, 42, 42];
  const bin = 41 / 20;
  const bins = Array.from({ length: 20 }, (_, i) => [1 + i * bin, 1 + (i + 1) * bin, gap.filter((v) => Math.min(19, Math.floor((v - 1) / bin)) === i).length / 8]);
  const CASES = [
    ['two uniforms with a gap', mix([[1, U(0, 1)], [1, U(10, 11)]]), [[0, 1, 0.5], [10, 11, 0.5]]],
    ['a table flat in the middle', make(steps([[0, 0], [1, 0.4], [9, 0.4], [10, 1]])), [[0, 1, 0.4], [9, 10, 0.6]]],
    ['a table with a jump', make(steps([[0, 0], [2, 0.3], [2, 0.7], [5, 1]])), [[0, 2, 0.3], [2, 2, 0.4], [2, 5, 0.3]]],
    ['a histogram with empty bins', make(given('histogram', gap, { bins: 20 })), bins],
    ['data joined by lines, with ties', make(given('interpolated', [1, 2, 2, 2, 3, 9])), joined([1, 2, 2, 2, 3, 9])],
    ['three thousand values', make(given('interpolated', many)), joined(many)],
    ['a mixture with a table', mix([[3, steps([[0, 0], [1, 0.4], [9, 0.4], [10, 1]])], [1, U(20, 30)]]), [[0, 1, 0.3], [9, 10, 0.45], [20, 30, 0.25]]],
    ['a mixture within one', mix([[1, U(0, 1)], [1, { family: 'mixture', parts: [{ w: 1, letter: 'A', spec: U(5, 6) }, { w: 3, letter: 'B', spec: U(50, 51) }] }]]), [[0, 1, 0.5], [5, 6, 0.125], [50, 51, 0.375]]],
  ];
  for (const [name, D, pieces] of CASES) {
    for (const at of [0.01, 0.2, 0.4, 0.55, 0.9]) {
      const t = D.quantile(at) + 0.01;
      const r = tailStats(D, t, at);
      const S = over(pieces, one, t);
      near(`${name}: the mean above ${t.toFixed(3)}`, r.above, over(pieces, power(1), t) / S, 1e-10);
      near(`${name}: the mean below it`, r.below, over(pieces, power(1), -Infinity, t) / (1 - S), 1e-10);
      near(`${name}: the excess over it`, r.excess, over(pieces, power(1), t) - t * S, 1e-10);
      /* beyond a level: all above the value there, and of a value by itself what is left over */
      const v = D.quantile(at);
      near(`${name}: the mean beyond ${100 * at} %`, r.tvar, (over(pieces, power(1), v) + v * (1 - at - over(pieces, one, v))) / (1 - at), 1e-10);
    }
  }
  /* and at a value by itself, alone and within a mixture, which is not above itself */
  {
    const alone = tailStats(make(given('interpolated', [1, 2, 2, 2, 3])), 2, 0.8);
    near('tied values: the mean above one of them', alone.above, 2.5, 1e-14);
    near('  up to it', alone.below, (0.25 * 1.5 + 0.5 * 2) / 0.75, 1e-14);
    const r = tailStats(mix([[1, given('interpolated', [1, 2, 2, 2, 3])], [1, N(0, 1)]]), 2, 0.8);
    const S = 0.125 + Phi(-2) / 2;
    near('tied values in a mixture: the mean above one of them', r.above, (0.125 * 2.5 + phi(2) / 2) / S, 1e-11);
    near('  up to it', r.below, (0.125 * 1.5 + 0.25 * 2 - phi(2) / 2) / (1 - S), 1e-11);
    near('  beyond a level that is within it', r.tvar, (0.125 * 2.5 + phi(2) / 2 + 2 * (0.2 - S)) / 0.2, 1e-11);
  }
  same('a level at the edge of a gap', [0.25, 0.5].map((l) => +tailStats(CASES[0][1], 0.5, l).tvar.toPrecision(12)), [7.25, 10.5]);

  /* between two bounds: the statistics, a value by itself at a bound kept */
  for (const [name, spec, pieces, lo, hi] of [
    ['a table', steps([[0, 0], [1, 0.4], [9, 0.4], [10, 1]]), [[0, 1, 0.4], [9, 10, 0.6]], 0.25, 9.5],
    ['a histogram', given('histogram', gap, { bins: 20 }), bins, 2, 41.5],
    ['joined data', given('interpolated', [1, 2, 2.5, 4, 8, 31]), joined([1, 2, 2.5, 4, 8, 31]), 1.5, 20],
    ['joined data, no upper bound', given('interpolated', [1, 2, 2.5, 4, 8, 31]), joined([1, 2, 2.5, 4, 8, 31]), 2.2, null],
    ['a jump at the lower bound', steps([[0, 0], [2, 0.3], [2, 0.7], [5, 1]]), [[2, 2, 0.4], [2, 5, 0.3]], 2, 4],
    ['a jump at the upper bound', steps([[0, 0], [2, 0.3], [2, 0.7], [5, 1]]), [[0, 2, 0.3], [2, 2, 0.4]], 1, 2],
    ['data moved', { ...given('interpolated', [1, 2, 2.5, 4, 8, 31]), shift: 3 }, joined([4, 5, 5.5, 7, 11, 34]), 4.5, 20],
  ]) {
    const D = make({ ...spec, trunc: { lo, hi } });
    const s = D.stats();
    const inside = [lo - 1e-13, hi ?? Infinity];
    const p = over(pieces, one, ...inside);
    const e = (f) => over(pieces, f, ...inside) / p;
    const m = e(power(1));
    const v = e(power(2, m));
    near(`${name}, cut: what is kept`, D.truncated.mass, p, 1e-12);
    near(`${name}, cut: the mean`, s.mean, m, 1e-11);
    near(`${name}, cut: the SD`, s.sd, Math.sqrt(v), 1e-11);
    near(`${name}, cut: the skewness`, s.skewness, e(power(3, m)) / v ** 1.5, 1e-9, 1e-11);
    near(`${name}, cut: the kurtosis`, s.kurtosis, e(power(4, m)) / v ** 2 - 3, 1e-9, 1e-10);
    near(`${name}, cut: the geometric mean`, s.gm, Math.exp(e(logs)), 1e-11);
    near(`${name}, cut: the median is one`, D.cdfLeft(s.median) <= 0.5 && D.cdf(s.median) >= 0.5 - 1e-12 ? 0 : 1, 0, 0);
    same(`${name}, cut: the ends`, D.support, [lo, hi ?? pieces[pieces.length - 1][1]]);
    if (!pieces.some(([a, b]) => a === b)) near(`${name}, cut: the entropy`, s.entropy, -pieces.reduce((t, [a, b, q]) => { const w = Math.min(b, hi ?? Infinity) - Math.max(a, lo); const part = w > 0 ? q * w / (b - a) / p : 0; return part > 0 ? t + part * Math.log(part / w) : t; }, 0), 1e-11);
    else check(`${name}, cut: no entropy with a value by itself`, Number.isNaN(s.entropy));
  }
  const all = make(given('interpolated', many)).stats();
  near('the geometric mean of many values', all.gm, Math.exp(over(joined(many), logs)), 1e-10);
  /* the logarithm's own spread, by midpoints in each piece */
  const l = Math.log(all.gm);
  near('  and its GSD', all.gsd, Math.exp(Math.sqrt(over(joined(many), (x, y) => { let s = 0; for (let i = 0; i < 50; i++) s += (Math.log(x + (y - x) * (i + 0.5) / 50) - l) ** 2; return s / 50; }))), 1e-7);
  const zero = make(given('interpolated', [0, 0, 0, 1, 2])).stats();
  check('zeros that are tied have no logarithm: a geometric mean of 0', zero.gm === 0 && Number.isNaN(zero.gsd), `${zero.gm} ${zero.gsd}`);
  same('  one that is not has', [make(given('interpolated', [0, 1])).stats().gm].map((v) => +v.toPrecision(12)), [+Math.exp(-1).toPrecision(12)]);
  same('one value alone between the bounds', (({ mean, sd, skewness, entropy }) => [mean, sd, Number.isNaN(skewness), Number.isNaN(entropy)])(make({ ...given('interpolated', [1, 2, 2, 2, 3]), trunc: { lo: 2, hi: 2 } }).stats()), [2, 0, true, true]);
  throws('bounds in a gap', () => make({ ...steps([[0, 0], [1, 0.4], [9, 0.4], [10, 1]]), trunc: { lo: 3, hi: 5 } }), 'no probability');
  throws('bounds the wrong way round', () => make({ ...steps([[0, 0], [1, 1]]), trunc: { lo: 0.6, hi: 0.5 } }), 'above the lower');

  /* kernels, whose integrals over a part are known */
  const data = [1.2, 1.9, 2.2, 2.6, 2.7, 3.3, 4.1, 4.1, 4.4, 5.8, 9.9, 10.3, 31];
  const kernel = (h, lo, hi, m) => {
    const [a, b] = [(lo - m) / h, (hi - m) / h];
    const p = a > 0 ? Phi(-a) - Phi(-b) : Phi(b) - Phi(a);
    const z1 = phi(a) - phi(b);
    const z2 = p + (Number.isFinite(a) ? a * phi(a) : 0) - (Number.isFinite(b) ? b * phi(b) : 0);
    return [p, m * p + h * z1, m * m * p + 2 * m * h * z1 + h * h * z2];
  };
  const kernels = (h, lo, hi, centres = data) => centres.map((m) => kernel(h, lo, hi, m)).reduce((s, r) => s.map((v, i) => v + r[i] / centres.length), [0, 0, 0]);
  for (const h of [0.3, 2]) {
    const K = make(given('kde', data, { bw: h }));
    for (const t of [2, 7.5, 20]) {
      const [p, m] = kernels(h, t, Infinity);
      near(`kernels of ${h}: the mean above ${t}`, tailStats(K, t, NaN).above, m / p, 1e-10);
      const [q, w] = kernels(h, -Infinity, t);
      near(`kernels of ${h}: the mean below it`, tailStats(K, t, NaN).below, w / q, 1e-10);
    }
    for (const [lo, hi] of [[0, null], [2.5, null], [3, 9.5], [null, 5]]) {
      const [p, m, m2] = kernels(h, lo ?? -Infinity, hi ?? Infinity);
      const s = make({ ...given('kde', data, { bw: h }), trunc: { lo, hi } }).stats();
      near(`kernels of ${h} between ${lo} and ${hi}: the mean`, s.mean, m / p, 1e-10);
      near(`kernels of ${h} between ${lo} and ${hi}: the SD`, s.sd, Math.sqrt(m2 / p - (m / p) ** 2), 1e-9);
    }
    /* of ln x: the mean above t is a sum of lognormals' */
    const L = make(given('kde', data, { bw: h / 3, log: true }));
    const above = (t) => data.reduce((s, x) => s + Math.exp(Math.log(x) + h * h / 18) * Phi(h / 3 - (Math.log(t / x)) / (h / 3)), 0) / data.length;
    near(`kernels of ln x: the mean above 7`, tailStats(L, 7, NaN).above, above(7) / L.sf(7), 1e-9);
  }
  /* cut evenly about 0 the mean is nothing, which no tolerance can be a part of */
  {
    const even = data.flatMap((x) => [x, -x]);
    const [p, , m2] = kernels(0.3, -5, 5, even);
    const s = make({ ...given('kde', even, { bw: 0.3 }), trunc: { lo: -5, hi: 5 } }).stats();
    check('kernels on both sides of 0: a mean of 0', Math.abs(s.mean) < 1e-13, s.mean);
    near('  and their SD', s.sd, Math.sqrt(m2 / p), 1e-9);
    const D = make(given('kde', even, { bw: 0.3 }));
    let asked = 0;
    expectation(D, (x) => { asked++; return [x]; }, 1);
    check('  to the rounding and no further', asked <= 60 * D.panels().xs.length, `${asked} for ${D.panels().xs.length}`);
  }
  /* what is between two bounds is no more work than all of it: a density that ends within a panel is not looked for there */
  for (const h of [0.3, 2]) {
    const sums = (trunc) => {
      const D = make({ ...given('kde', data, { bw: h }), trunc });
      let n = 0;
      expectation({ ...D, pdf: (x) => { n++; return D.pdf(x); } }, (x) => [x], 1);
      return n;
    };
    const [part, whole] = [sums({ lo: 3.01, hi: 9.53 }), sums({})];
    check(`kernels of ${h} between bounds: fewer sums than all of it takes`, part > 0 && part < whole, `${part} and ${whole}`);
  }
  /* what no number of halvings settles is given up in time */
  {
    let asked = 0;
    const wild = (x) => { if (++asked > 1e5) throw new Error('without end'); return [Math.sin(1e9 * x)]; };
    const cuts = Array.from({ length: 51 }, (_, i) => i);
    const [v] = integrateCutsVec(wild, cuts, 1);
    check('an integrand that is not to be had by halving: an end to it', Math.abs(v) < 5 && asked > 1e4, `${v} after ${asked}`);
    /* and does not take the halvings from what is */
    const peak = (x) => [x < 6000 ? 1e-7 * Math.sin(1e9 * x) : 1 / (1e-4 + (x - 6000.4) ** 2)];
    /* a jump between the end of a piece and the first node in it */
    near('  a jump next to an end', integrateCutsVec((x) => [x < 0.01 ? 2 : 1], [0, 1, 2, 3], 1, { smooth: true })[0], 3.01, 1e-10);
    /* in pieces so short that a value next to an end is that end but for the rounding, what is beyond it is no corner */
    {
      const at = [1, 1 + 1e-10, 1 + 2e-10, 5];
      let asked = 0;
      const [v] = integrateCutsVec((x) => { asked++; return [x < at[1] ? 1 : x < at[2] ? 2 : 3]; }, at, 1, { smooth: true, weights: [1e10, 1e10, 0.25] });
      check('  pieces with hardly a number in them', close(v, 6, 1e-6) && asked < 60, `${v} after ${asked}`);
    }
    /* a corner somewhere in each of some sixty: it is come as near to as was asked for */
    const off = Array.from({ length: 12 }, () => {
      const at = Array.from({ length: 41 + Math.floor(40 * next()) }, next);
      const [v] = integrateCutsVec((x) => { const i = Math.min(at.length - 1, Math.floor(x)); return [Math.abs(x - i - at[i])]; }, Array.from({ length: at.length + 1 }, (_, i) => i), 1);
      const want = at.reduce((s, a) => s + (a * a + (1 - a) ** 2) / 2, 0);
      return Math.abs(v - want) / want;
    });
    check('  a corner in every piece', Math.max(...off) < 3e-10, Math.max(...off));
    near('  a narrow peak after six thousand pieces that never settle', integrateCutsVec(peak, Array.from({ length: 6002 }, (_, i) => i), 1)[0], 100 * (Math.atan(60) + Math.atan(40)), 1e-8);
  }
  /* over a thousand pieces and more each has four nodes, and one where those see a cubic and no more has all it needs */
  {
    const [P2, P6] = [(s) => (3 * s * s - 1) / 2, (s) => (231 * s ** 6 - 315 * s ** 4 + 105 * s * s - 5) / 16];
    /* so much of a square that at the nodes the sixth power leaves nothing of one */
    const [outer, inner] = [1 - 2e-6, Math.sqrt(0.2)];
    const w = 1 / 15 / (outer ** 2 - 0.2);
    const square = (g) => w * P2(outer) * g(outer) + (0.5 - w) * P2(inner) * g(inner);
    let asked = 0;
    const f = (x) => { asked++; const s = 2 * x - 1; return [x < 1 ? 1 + s ** 3 + P6(s) - square(P6) / square(P2) * P2(s) : 1]; };
    near('a piece that four nodes take for another', integrateCutsVec(f, Array.from({ length: 1201 }, (_, i) => i), 1)[0], 1200, 1e-12);
    check('  and no more nodes than that for the others', asked < 1200 * 4 + 200, asked);
  }
  /* two corners a hair apart are two: what is between them is not nothing */
  for (const smooth of [false, true]) {
    const [from, to] = [0.3, 0.3 + 5e-10];
    near(`a peak of five ten-billionths${smooth ? ', by halving' : ''}`, expectation(make(U(0, 1)), (x) => [x > from && x < to ? 1e9 : 1], 1, { cuts: [from, to], smooth })[0], 1 + (to - from) * (1e9 - 1), 1e-7);
  }
  /* moved, everything is where it was, so much further on */
  const plain = tailStats(make(given('kde', data, { bw: 0.3 })), 2, 0.9);
  const onward = tailStats(make({ ...given('kde', data, { bw: 0.3 }), shift: 100 }), 102, 0.9);
  for (const k of ['above', 'below', 'tvar']) near(`kernels moved by 100: ${k}`, onward[k], plain[k] + 100, 1e-12);
  /* cut or moved, the page still shows the bandwidth and the bins of the data, and by how much it is moved */
  const cut = (spec) => make({ ...spec, shift: 5, trunc: { lo: 7, hi: 14 } });
  same('cut and moved: the bandwidth, the bins and the shift are kept',
    [cut(given('kde', data, { bw: 0.7 })).prepared.h, cut(given('histogram', data, { bins: 7 })).prepared.bins.counts.length, ...[given('kde', data), given('interpolated', data), { family: 'mixture', parts: [{ w: 1, letter: 'A', spec: N(3, 1) }] }, N(3, 1)].map((s) => cut(s).shift)], [0.7, 7, 5, 5, 5, 5]);
  /* the work there is in it: a few values from each piece, and none of the empty stretches between data */
  let asked = 0;
  expectation(CASES[5][1], (x) => { asked++; return [x]; }, 1);
  check('three thousand pieces: not nine values from each', asked < 9 * 3000, asked);
  const wide = make(given('kde', [1, 1.1, 1.2, 1e6, 1e6 + 0.1], { bw: 0.1 })).panels().xs.length;
  check('kernels a million bandwidths apart: panels where they are', wide < 200, wide);
  const far = mix([[1, N(0, 1)], [2, N(100, 1)]]);
  near('two normals far apart: the mean above 50', tailStats(far, 50, NaN).above, 100, 1e-13);
  near('  above −1', tailStats(far, -1, NaN).above, (phi(1) / 3 + 200 / 3) / (Phi(1) / 3 + 2 / 3), 1e-12);
  /* a kernel density is evaluated and not inverted: with 2,000 values a quantile is a search through all of them */
  const big = make(given('kde', many.slice(0, 2000)));
  let turned = 0;
  for (const f of ['quantile', 'isf', 'at']) { const real = big[f]; big[f] = (...a) => { turned++; return real(...a); }; }
  tailStats(big, 5, 0.9);
  compare(big, make(N(4, 2)));
  check('  its quantiles are not asked for more than a few times', turned < 20, turned);

  /* moments that hardly exist, most of which lies past any quantile there is a number for: a Pareto tail from t on is one
     from t, and of Student's t the mean above 0 and of the F the mean above a value are known */
  for (const alpha of [1.001, 1.01, 1.05]) {
    const P = make(pareto10(alpha));
    near(`a Pareto tail of ${alpha}: the mean above 2`, tailStats(P, 2, NaN).above, 2 * alpha / (alpha - 1), 1e-10);
    near('  beyond 90 %', tailStats(P, NaN, 0.9).tvar, P.quantile(0.9) * alpha / (alpha - 1), 1e-10);
    near('  its mean from 3 on', make({ ...pareto10(alpha), trunc: { lo: 3, hi: null } }).stats().mean, 3 * alpha / (alpha - 1), 1e-10);
  }
  for (const alpha of [2.01, 4.03]) {
    const s = make({ ...pareto10(alpha), trunc: { lo: 3, hi: null } }).stats();
    near(`a Pareto tail of ${alpha} from 3 on: the variance`, s.variance, 9 * alpha / ((alpha - 1) ** 2 * (alpha - 2)), 1e-10);
    if (alpha > 4) near('  the kurtosis', s.kurtosis, 6 * (alpha ** 3 + alpha ** 2 - 6 * alpha - 2) / (alpha * (alpha - 3) * (alpha - 4)), 1e-9);
  }
  near('a power of −0.99 at the end of a piece of a tenth', integrate01Vec((u, c) => [c ** -0.99], 1, { breaks: [0.9] })[0], 100, 1e-10);
  near('  at the start of one of two, three times over', integrateCutsVec((x) => [x ** -0.99], [0, 2, 3], 1, { weights: [3, 0] })[0], 300 * 2 ** 0.01, 1e-10);
  /* a lognormal so wide that x still grows faster than its probability falls where the numbers end */
  for (const sigma of [20, 22]) {
    const L = make({ family: 'lognormal', params: { mu: 0, sigma } });
    near(`a lognormal of ${sigma}: the mean above its median`, tailStats(L, 1, NaN).above, 2 * Math.exp(sigma ** 2 / 2), 1e-12);
  }
  {
    const T = make({ family: 'studentt', params: { nu: 1.01, mu: 0, sigma: 1 } });
    near('Student’s t of 1.01: the mean above 0', tailStats(T, 0, NaN).above, 2 * 1.01 * T.pdf(0) / 0.01, 1e-10);
    const [d1, d2, t] = [5, 2.02, 3];
    const V = make({ family: 'f', params: { d1, d2 } });
    near('an F of 5 and 2.02: the mean above 3', tailStats(V, t, NaN).above, d2 / (d2 - 2) * betaInc(d2 / 2 - 1, d1 / 2 + 1, d2 / (d1 * t + d2), d1 * t / (d1 * t + d2))[0] / V.sf(t), 1e-10);
    /* where a tail is the power it begins with: the incomplete beta's inverse, and Student's t past the squares there are */
    for (const p of [1e-20, 1e-150, 1e-240, 1e-275]) near(`the incomplete beta that is ${p}`, betaIncInv(1.01, 2.5, p, 1)[0], Math.exp((Math.log(1.01 * p) + lbeta(1.01, 2.5)) / 1.01), 1e-12);
    const [nu, z] = [1.01, 1e200];
    const C = nu ** (nu / 2) / (nu / 2) / Math.exp(lbeta(nu / 2, 0.5));   // P(|T| > z) = C z^-nu
    near('Student’s t past the squares: 1 − cdf', T.sf(z), C * z ** -nu / 2, 1e-12);
    near('  cdf on the other side', T.cdf(-z), C * z ** -nu / 2, 1e-12);
    near('  the density', T.logpdf(z), Math.log(C * nu / 2) - (nu + 1) * Math.log(z), 1e-13);
    near('  the value beyond which that is', T.isf(T.sf(z)), z, 1e-12);
    near('  and below', T.quantile(T.cdf(-z)), -z, 1e-12);
    same('  no end to it', [T.sf(Infinity), T.cdf(-Infinity), T.isf(0), T.quantile(0)], [0, 0, Infinity, -Infinity]);
  }

  /* for everything there is, what lies above and below a value makes the whole mean */
  for (const [name, spec] of [
    ...FAMILIES.filter((f) => f.kind === 'continuous').map((f) => [f.id, { family: f.id, params: f.defaults }]),
    ['data', given('interpolated', data)], ['histogram', given('histogram', data, { bins: 10 })], ['kernels', given('kde', data)], ['kernels of ln x', given('kde', data, { log: true })],
    ['narrow in wide', { family: 'mixture', parts: [{ w: 1, letter: 'A', spec: N(0, 1) }, { w: 1, letter: 'B', spec: N(0.3, 1e-4) }] }],
  ]) {
    const D = make(spec);
    const { mean, sd } = D.stats();
    if (!Number.isFinite(sd)) continue;
    const off = Math.max(...[0.03, 0.4, 0.77].map((u) => { const t = D.quantile(u); const r = tailStats(D, t, NaN); return Math.abs(D.cdf(t) * r.below + D.sf(t) * r.above - mean) / sd; }));
    check(`above and below make the mean: ${name}`, off < 1e-9, off);
  }

  /* two distributions, exactly */
  const exactly = (name, X, Y, want, tol = 1e-8) => { const c = compare(make(X), make(Y)); for (const [k, v] of Object.entries(want)) near(`${name}: ${k}`, c[k], v, tol, 1e-10); return c; };
  const third = 2 / Math.PI * Math.atan(0.5);
  exactly('two Cauchys one apart', { family: 'cauchy', params: { x0: 0, gamma: 1 } }, { family: 'cauchy', params: { x0: 1, gamma: 1 } },
    { pGreater: 0.5 - Math.atan(0.5) / Math.PI, pEqual: 0, overlap: 1 - third, ks: third, wasserstein: Infinity, klXY: Math.log(1.25) });
  const x0 = (2 / 1.2) ** 1.25;
  const rise = x0 ** -1.2 - x0 ** -2;
  exactly('Pareto tails of 1.2 and 2', pareto10(1.2), pareto10(2), { pGreater: 2 / 3.2, overlap: 1 - rise, ks: rise, wasserstein: 4, hellinger: Math.sqrt(1 - Math.sqrt(2.4) / 1.6), klXY: Math.log(0.6) + 2 / 1.2 - 1 });
  /* tails so long that the area between them is far out, where 1 less a cumulative probability has no digits left */
  exactly('  of 1.05 and 1.5', pareto10(1.05), pareto10(1.5), { wasserstein: 18 }, 1e-10);
  exactly('a narrow one in a wide one', N(0, 1), N(0.3, 1e-4), { pGreater: 1 - Phi(0.3 / Math.sqrt(1 + 1e-8)), hellinger: Math.sqrt(1 - Math.sqrt(2e-4 / (1 + 1e-8)) * Math.exp(-0.0225 / (1 + 1e-8))) }, 2e-7);
  exactly('a uniform over the gap of two', { family: 'mixture', parts: [{ w: 1, letter: 'A', spec: U(0, 1) }, { w: 1, letter: 'B', spec: U(10, 11) }] }, U(0, 11),
    { pGreater: 0.5 * 0.5 / 11 + 0.5 * 10.5 / 11, overlap: 2 / 11, ks: 0.5 - 1 / 11, hellinger: Math.sqrt(1 - 2 * Math.sqrt(0.5 / 11)), klXY: Math.log(5.5), klYX: Infinity,
      /* the area between the curves: |x/2 - x/11| up to 1, |1/2 - x/11| to 10, and the first again */
      wasserstein: 2 * (0.5 - 1 / 11) / 2 + 2 * (5.5 - 1) ** 2 / 22 });
  /* tied values in both: 1/4 on (1, 2), 1/2 at 2, 1/4 on (2, 3) against 1/4 on (0, 2), 1/4 at 2, 1/4 on (2, 4), 1/4 at 4 */
  exactly('tied values in both', given('interpolated', [1, 2, 2, 2, 3]), given('interpolated', [0, 2, 2, 4, 4]),
    { pGreater: 0.3125, pEqual: 0.125, pLess: 0.5625, overlap: 0.5, ks: 0.375, hellinger: Math.sqrt(1 - 2 * Math.sqrt(1 / 32) - Math.sqrt(1 / 8)), klXY: Math.LN2, klYX: Infinity });
  exactly('tied values in one', given('interpolated', [1, 2, 2, 2, 3]), N(2, 1), { pGreater: 0.5, pEqual: 0, klXY: Infinity, klYX: Infinity });
  exactly('tied values and a count', given('interpolated', [1, 2, 2, 2, 3]), { family: 'table', mode: 'pmf', rows: [[2, 0.4], [7, 0.6]] }, { pEqual: 0.2, pGreater: 0.1, pLess: 0.7 });
  /* half of it on (0, 2), at 2 and on (2, 5) with 0.3, 0.4 and 0.3, half on (8, 10), against 1/4 on (1, 2), 1/2 at 2 and 1/4 on (2, 3) */
  exactly('a value by itself within a mixture', { family: 'mixture', parts: [{ w: 1, letter: 'A', spec: steps([[0, 0], [2, 0.3], [2, 0.7], [5, 1]]) }, { w: 1, letter: 'B', spec: U(8, 10) }] }, given('interpolated', [1, 2, 2, 2, 3]),
    { pEqual: 0.1, pGreater: 0.703125, pLess: 0.196875, overlap: 0.325, ks: 0.6, hellinger: Math.sqrt(1 - Math.sqrt(0.075 / 4) - Math.sqrt(0.1) - Math.sqrt(0.0125)), klXY: Infinity, klYX: Math.log(0.25 / 0.075) / 4 + Math.log(2.5) / 2 + Math.log(5) / 4 });
  /* a density that rises without bound inside the range of a histogram of sixty bins: the root of a gamma's density is another's */
  {
    const root = make({ family: 'gamma', params: { k: 0.75, theta: 2 } });
    const by = 1.2254167024651776 * 2 ** 0.75 / Math.PI ** 0.25;
    const bars = [-1.03, 5, ...Array.from({ length: 60 }, (_, i) => Array(1 + (i % 3)).fill(-1.03 + 6.03 * (i + 0.5) / 60)).flat()];
    const D = make(given('histogram', bars, { bins: 60 }));
    let bc = 0;
    for (let i = 0; i < 60; i++) { const [a, b] = [i, i + 1].map((j) => -1.03 + 6.03 * j / 60); bc += Math.sqrt(D.pdf((a + b) / 2)) * by * (root.cdf(b) - root.cdf(a)); }
    exactly('a gamma without bound at 0 within sixty bins', given('histogram', bars, { bins: 60 }), { family: 'gamma', params: { k: 0.5, theta: 1 } }, { hellinger: Math.sqrt(1 - bc) });
    /* and where the bins begin at it: the divergence takes the mean of ln x from 0 on */
    const from0 = given('histogram', [0, 6, ...Array.from({ length: 60 }, (_, i) => Array(1 + (i % 3)).fill((i + 0.5) / 10)).flat()], { bins: 60 });
    const L = (x) => (x > 0 ? x * Math.log(x) - x : 0);
    let kl = Math.log(Math.PI) / 2;
    for (let i = 0; i < 60; i++) { const [a, b] = [i / 10, (i + 1) / 10]; const d = make(from0).pdf((a + b) / 2); kl += d * (0.1 * Math.log(d) + (L(b) - L(a)) / 2 + (b * b - a * a) / 2); }
    exactly('  bins from 0 on', from0, { family: 'gamma', params: { k: 0.5, theta: 1 } }, { klXY: kl });
  }
  /* the largest gap to a count is at one of its values or just below it, a rare one too; and the area between a
     normal's curve and its steps has a closed form: that of Phi is z Phi(z) + phi(z) */
  const steps3 = { family: 'poisson', params: { lambda: 3 } };
  const of20000 = { family: 'binomial', params: { n: 20000, p: 0.3 } };
  for (const [name, X, Y, from, to] of [
    ['a count and a normal', steps3, N(3, Math.sqrt(3)), 0, 40],
    ['one furthest from it just below a value', { family: 'binomial', params: { n: 10, p: 0.8 } }, N(8, Math.sqrt(1.6)), 0, 10],
    ['two counts', steps3, { family: 'poisson', params: { lambda: 5 } }, 0, 60],
    ['a Poisson of 60 and its normal', { family: 'poisson', params: { lambda: 60 } }, N(60, Math.sqrt(60)), 0, 160],
    ['a binomial of 20,000 and its normal', of20000, N(6000, Math.sqrt(4200)), 5400, 6600],
  ]) {
    const [P, Q] = [make(X), make(Y)];
    const [c, d] = [compare(P, Q), compare(Q, P)];
    const below = (D, k) => D.cdf(D.kind === 'discrete' ? k - 1 : k);
    let most = 0;
    for (let k = from; k <= to; k++) most = Math.max(most, Math.abs(P.cdf(k) - Q.cdf(k)), Math.abs(below(P, k) - below(Q, k)));
    near(`${name}: K–S`, c.ks, most, 1e-12);
    near('  the other way round', d.ks, most, 1e-12);
    let area = 0;
    if (Q.kind === 'discrete') for (let k = from; k < to; k++) area += Math.abs(P.cdf(k) - Q.cdf(k));
    else {
      const { mu, sigma } = Y.params;
      const upTo = (x) => { const z = (x - mu) / sigma; return sigma * (z * Phi(z) + phi(z)); };
      area = upTo(from) + upTo(2 * mu - to);
      for (let k = from; k < to; k++) {
        const c = P.cdf(k);
        const x = c > 0 && c < 1 ? Math.min(k + 1, Math.max(k, Q.quantile(c))) : k;
        area += Math.abs(c * (x - k) - upTo(x) + upTo(k)) + Math.abs(c * (k + 1 - x) - upTo(k + 1) + upTo(x));
      }
    }
    near(`${name}: the area between them`, c.wasserstein, area, 1e-8);
    near('  the other way round', d.wasserstein, area, 1e-8);
  }
  {
    const Y = make(N(6000, Math.sqrt(4200)));
    const real = Y.cdf;
    let calls = 0;
    Y.cdf = (x) => { calls++; return real(x); };
    compare(make(of20000), Y);
    check('  its steps are gone through at little more than one evaluation each', calls < 25000, calls);
  }
  /* values further apart: a curve that crosses the level between two of them, a value by itself there, a tail without end */
  const two = (a, p, b) => ({ family: 'table', mode: 'pmf', rows: [[a, p], [b, 1 - p]] });
  exactly('two tables', two(0, 0.5, 10), two(2, 0.5, 5), { ks: 0.5, wasserstein: 1 + 2.5, pGreater: 0.5, pLess: 0.5, pEqual: 0 });
  exactly('steps after all of a curve', two(5, 0.5, 6), U(0, 1), { ks: 1, wasserstein: 5, pGreater: 1 });
  exactly('steps and tied values', two(2, 0.4, 7), given('interpolated', [1, 2, 2, 2, 3]), { ks: 0.6, wasserstein: 0.125 + 0.475 + 2.4 });
  exactly('steps over a value by itself', given('interpolated', [4, 5, 5, 5, 6]), two(0, 0.5, 10), { pGreater: 0.5, ks: 0.5, wasserstein: 2 + 0.375 + 0.375 + 2 });
  exactly('  one where a step is', two(0, 0.5, 2), given('interpolated', [1, 2, 2, 2, 3]), { ks: 0.5, wasserstein: 0.5 + 0.375 + 0.125 });
  exactly('tied values and a curve that ends at them', given('interpolated', [1, 2, 2, 2, 3]), U(1, 2), { ks: 0.75, wasserstein: 0.375 + 0.125 });
  near('  the gap just below them, to the last digit', compare(make(given('interpolated', [1, 2, 2, 2, 3])), make(U(1, 2))).ks, 0.75, 1e-13);
  /* two rises of 0.004 within a step from 0 to 10 at level 0.5; the rest between 20 and 21, in the step to 100 at level 0.7 */
  const t = 0.692 / 0.992;
  exactly('two small rises within a step', { family: 'table', mode: 'pmf', rows: [[0, 0.5], [10, 0.2], [100, 0.3]] },
    { family: 'mixture', parts: [[4, U(1, 1.001)], [4, U(6, 6.001)], [992, U(20, 21)]].map(([w, spec], i) => ({ w, letter: 'ABC'[i], spec })) },
    { ks: 0.692, wasserstein: 5 - 0.004 * (8.9995 + 3.9995) + 6.92 + (0.692 * t - 0.496 * t * t) + (0.496 * (1 - t * t) - 0.692 * (1 - t)) + 0.3 * 79 });
  const tail = (a, b = Infinity) => 4 * (a ** -0.25 - b ** -0.25);
  exactly('steps and a long tail', two(1, 0.5, 4), pareto10(1.25), { ks: 0.5, wasserstein: tail(1, 2 ** 0.8) - (2 ** 0.8 - 1) / 2 + (4 - 2 ** 0.8) / 2 - tail(2 ** 0.8, 4) + tail(4) });
  exactly('  one too long for a mean', two(1, 0.5, 4), pareto10(0.9), { wasserstein: Infinity });
  /* a count of tens of millions of values: exponentials in steps, of which all of it is known */
  {
    const p = 1e-6;
    const q = 1 - p;
    const geometric = (p) => ({ family: 'geometric', params: { p } });
    const exponential = (lambda) => ({ family: 'exponential', params: { lambda } });
    const lambda = -Math.log1p(-p);
    exactly('a geometric of one in a million and its exponential', geometric(p), exponential(lambda), { pGreater: q / (1 + q), pLess: 1 / (1 + q), pEqual: 0, ks: p, wasserstein: 1 / lambda - q / p });
    const k = Math.floor(Math.LN2 / p);
    exactly('  another one', exponential(2e-6), geometric(p), { pLess: 1 - p / (1 - q * Math.exp(-2e-6)), pEqual: 0, ks: q ** (k + 1) - Math.exp(-2e-6 * (k + 1)), wasserstein: q / p - 5e5 });
    exactly('  two of them', geometric(p), geometric(2 * p), { ks: q ** (k + 1) - (1 - 2 * p) ** (k + 1), wasserstein: 5e5 });
    const one = { pGreater: 0.9999 * p / (1 - 0.9999 * q), pLess: 1e-4 * q / (1 - 0.9999 * q), pEqual: 1e-4 * p / (1 - 0.9999 * q), wasserstein: 990000 };
    exactly('  one with a list and one without', geometric(1e-4), geometric(p), one);
    exactly('  the other way round', geometric(p), geometric(1e-4), { ...one, pGreater: one.pLess, pLess: one.pGreater });
    /* near its normal such a count is off by its skewness alone, 1/s: (1 - z^2) phi(z) / 6s, and half a step */
    const s = Math.sqrt(1e11);
    exactly('a Poisson of 10^11 and its normal', { family: 'poisson', params: { lambda: 1e11 } }, N(1e11, s), { ks: (1 / 2 + 1 / 6) * phi(0) / s, wasserstein: (2 * Phi(2) - 1) * 11 / 36 + phi(2) / 9 }, 1e-6);
  }
  /* a kernel density has no end: the divergence to it is finite, and what a sum over x makes it */
  {
    const kde = (x, h, xs = data) => { const e = xs.map((m) => -(((x - m) / h) ** 2) / 2); const top = Math.max(...e); return top + Math.log(e.reduce((s, v) => s + Math.exp(v - top), 0) / xs.length / h / Math.sqrt(2 * Math.PI)); };
    /* over x = 4 + s t, or x = t^8 for a density without bound at 0 */
    const from = (D, h, n, at, xs) => { const P = make(D); let s = 0; for (let i = 0; i < n; i++) { const [x, dx] = at((i + 0.5) / n); const p = P.pdf(x); if (p > 0) s += p * (P.logpdf(x) - kde(x, h, xs)) * dx / n; } return s; };
    const wide = (s) => (t) => [4 + s * (24 * t - 12), 24 * s];
    near('the divergence of a normal from a kernel density', compare(make(N(4, 2)), make(given('kde', data, { bw: 0.5 }))).klXY, from(N(4, 2), 0.5, 40000, wide(2)), 1e-7);
    for (const [name, D, n, at] of [['a wide normal', N(4, 9), 200000, wide(9)], ['a gamma without bound at 0', { family: 'gamma', params: { k: 0.3, theta: 10 } }, 200000, (t) => [700 * t ** 8, 5600 * t ** 7]]]) {
      const Q = make(given('kde', data, { bw: 0.05 }));
      const c = compare(make(D), Q);
      near(`  ${name} from one of narrow kernels`, c.klXY, from(D, 0.05, n, at), 1e-8);
      check('    of more than forty pieces', Q.panels().xs.length > 45, Q.panels().xs.length);
    }
    /* tied values: where one kernel takes over from another is not midway between the two */
    const tied = [...Array(9).fill(0), 1, ...Array(5).fill(2.3), 3.5, ...Array(30).fill(4.7), 6, 7.7];
    near('  from one of tied values', compare(make(N(4, 3)), make(given('kde', tied, { bw: 0.05 }))).klXY, from(N(4, 3), 0.05, 400000, wide(3), tied), 1e-8);
    /* some where the corner in a gap is not seen by the nodes over all of the gap, and some that take the halves */
    const seen = [1.5, 1.5, 2.5, 2.8, ...Array(5).fill(3.3), ...Array(5).fill(5.9), 6.2, 6.2, 6.3, 6.3, 6.9, 7.1, 7.1, 7.6, 8.2, 9.1, 9.1];
    near('  from one whose gaps have to be cut', compare(make(N(5, 4.1)), make(given('kde', seen, { bw: 0.05 }))).klXY, from(N(5, 4.1), 0.05, 400000, wide(4.1), seen), 1e-8);
    near('  from one far narrower than it', compare(make(N(5, 1)), make(given('kde', data, { bw: 0.05 }))).klXY, from(N(5, 1), 0.05, 400000, wide(1)), 1e-9);
    /* a tail that has no third moment, over kernels: past the last of them ln q is its parabola, and E[x^2] is known */
    {
      const [alpha, h, T, last] = [2.5, 0.05, 40, 31];
      const beyond = alpha * (T ** (2 - alpha) / (alpha - 2) - 2 * last * T ** (1 - alpha) / (alpha - 1) + last ** 2 * T ** -alpha / alpha) / (2 * h * h)
        + T ** -alpha * (Math.log(alpha) - (alpha + 1) * (Math.log(T) + 1 / alpha) + Math.log(data.length * h * Math.sqrt(2 * Math.PI)));
      near('  of a Pareto tail from it', compare(make(pareto10(alpha)), make(given('kde', data, { bw: h }))).klXY, from(pareto10(alpha), h, 400000, (t) => [1 + 39 * t, 39]) + beyond, 1e-8);
    }
    /* and what it costs: ten values from each panel, and as many again from the halves of those near a corner */
    for (const h of [0.5, 0.05]) {
      const K = make(given('kde', data, { bw: h }));
      let asked = 0;
      expectation(K, (x) => { asked++; return [x, x * x]; }, 2);
      check(`  an expectation over kernels of ${h}: a few values from each panel`, asked <= 24 * K.panels().xs.length, `${asked} for ${K.panels().xs.length}`);
    }
    for (const x of [-400, 400, -1e40, 1e100]) near(`a kernel density far from every value, at ${x}`, make(given('kde', data, { bw: 0.5 })).logpdf(x), kde(x, 0.5), 1e-13);
    near('  of ln x, below them all', make(given('kde', data, { bw: 0.1, log: true })).logpdf(1e-9), (() => { const y = Math.log(1e-9); const e = data.map((m) => -(((y - Math.log(m)) / 0.1) ** 2) / 2); const top = Math.max(...e); return top + Math.log(e.reduce((a, v) => a + Math.exp(v - top), 0) / data.length / 0.1 / Math.sqrt(2 * Math.PI)) - y; })(), 1e-12);
  }
  /* densities that have no bound at an end, or are spread over tens of powers of ten: from closed forms, and the overlap
     from the cumulative functions where the densities cross, by mpmath */
  {
    const G = (k, theta) => ({ family: 'gamma', params: { k, theta } });
    const beta = (alpha, beta) => ({ family: 'beta', params: { alpha, beta, lo: 0, hi: 1 } });
    const L = (mu, sigma) => ({ family: 'lognormal', params: { mu, sigma } });
    exactly('two gammas without bound at 0', G(0.5, 1), G(0.7, 2), { hellinger: 0.29082987700557518, overlap: 0.6935966895984477, klXY: 0.31640733520321284, klYX: 0.420919395373474 });
    exactly('  hardly anything but at 0', G(0.05, 1), G(0.06, 4), { hellinger: 0.14039308808359984, overlap: 0.89824051925622512, klXY: 0.063432373609606114, klYX: 0.12641609388977657 });
    exactly('  one of them, and one with none there', G(0.1, 1), G(3, 1), { hellinger: 0.89231408970416003, overlap: 0.071223593565589891, klXY: 28.669323856017862, klYX: 4.2356400429598154 });
    /* next to 1 a number has sixteen digits, and of these values a few in a billion are nearer to it than that */
    exactly('one without bound at both ends and a uniform', beta(0.5, 0.5), U(0, 1), { hellinger: 0.20981516872654848, overlap: 0.78948633764698132, klXY: Math.log(4 / Math.PI), klYX: Math.log(Math.PI) - 1 }, 1e-7);
    exactly('two wide lognormals', L(0, 3), L(1, 4), { hellinger: 0.17307002904861616, overlap: 0.82940232213300535, klXY: Math.log(4 / 3) + (9 + 1) / 32 - 0.5 });
    /* and of these one in eighty */
    const c = compare(make(beta(0.1, 0.1)), make(beta(0.3, 0.2)));
    check('  two betas nearly all at the ends', close(c.hellinger, 0.3042441698886914, 1e-2) && close(c.overlap, 0.68826, 1e-3) && c.klXY > 0 && c.klXY < 1, JSON.stringify(c));
  }
  /* values that are the same but for the rounding of a sum are tied; others may be as near one another as they like */
  {
    const [a, b] = [[0.1 + 0.2, 0.3, 1, 2, 3], [0.3, 0.3, 1, 2, 3]].map((v) => make(given('interpolated', v)));
    const all = (D) => [tailStats(D, 0.5, 0.9), compare(D, make(N(1, 1))), compare(D, D), D.stats()];
    same('0.1 + 0.2 and 0.3', JSON.parse(JSON.stringify(all(a))), JSON.parse(JSON.stringify(all(b))));
    near('  the mean below 0.5', tailStats(a, 0.5, 0.9).below, (0.25 * 0.3 + (0.25 * 0.2 / 0.7) * 0.4) / (0.25 + 0.25 * 0.2 / 0.7), 1e-14);
    for (const by of [1e-13, 1e-11, 1e-8]) {
      const D = make(given('interpolated', [1, 1 + by, 1 + 2 * by, 5]));
      near(`values ${by} apart: all there is of them`, expectation(D, () => [1], 1)[0], 1, 1e-14);
      exactly(`  and a normal`, given('interpolated', [1, 1 + by, 1 + 2 * by, 5]), N(1, 1), { pGreater: 2 / 3 * 0.5 + (4 * Phi(4) + phi(4) - phi(0)) / 12 }, 1e-8);
    }
  }
  /* two sets of values joined by lines: between their curves there are straight pieces, and that they cross sixty times */
  {
    const curve = (v) => { const s = [...v].sort((x, y) => x - y); let j = 0; return { s, F: (x) => { if (x <= s[0]) return 0; if (x >= s[s.length - 1]) return 1; while (s[j + 1] <= x) j++; return (j + (x - s[j]) / (s[j + 1] - s[j])) / (s.length - 1); } }; };
    const between = (v, w) => {
      const [A, B] = [curve(v), curve(w)];
      const at = [...A.s, ...B.s].sort((x, y) => x - y);
      let [area, p] = [0, A.F(at[0]) - B.F(at[0])];
      for (let i = 1; i < at.length; i++) { const q = A.F(at[i]) - B.F(at[i]); area += (at[i] - at[i - 1]) * (p * q < 0 ? (p * p + q * q) / Math.abs(p - q) / 2 : Math.abs(p + q) / 2); p = q; }
      return area;
    };
    const others = Array.from({ length: 1990 }, () => Math.exp(next() + next() + next()));
    near('two thousand values and others like them: the area between', compare(make(given('interpolated', many)), make(given('interpolated', others))).wasserstein, between(many, others), 1e-12);
    /* against a curve: what it crosses, it crosses anywhere between two values */
    const few = others.slice(0, 80).sort((x, y) => x - y);
    const Q = make(given('kde', few));
    let area = 0;
    for (let i = 0; i + 1 < few.length; i++) for (let k = 0; k < 200; k++) { const t = (k + 0.5) / 200; area += Math.abs((i + t) / (few.length - 1) - Q.cdf(few[i] + t * (few[i + 1] - few[i]))) * (few[i + 1] - few[i]) / 200; }
    area += expectation(Q, (x) => [x < few[0] ? few[0] - x : x > few[79] ? x - few[79] : 0], 1, { cuts: [few[0], few[79]] })[0];
    near('  eighty values and their own kernel density', compare(make(given('interpolated', few)), Q).wasserstein, area, 1e-5);
    /* and what it costs with thousands: hardly more of the kernels than there are places in their curves worth looking at */
    const K = make(given('kde', others));
    let asked = 0;
    for (const f of ['pdf', 'logpdf', 'cdf', 'sf']) { const real = K[f]; K[f] = (x) => { asked++; return real(x); }; }
    compare(make(given('interpolated', others)), K);
    check('  a kernel density\'s sums are not gone through for every value', asked < 6000, asked);
  }
  /* two hundred thousand of them and a normal: the divergence is in their entropy and their moments, the mean of what
     lies above 6 in a sum, and the largest gap at one of them */
  {
    const normal = make(N(5, 2));
    const v = Float64Array.from({ length: 200001 }, () => normal.quantile(next())).sort();
    const D = make(given('interpolated', Array.from(v)));
    const s = D.stats();
    const c = compare(D, normal);
    near('two hundred thousand values and a normal: the divergence', c.klXY, Math.log(2 * Math.sqrt(2 * Math.PI)) + (s.variance + (s.mean - 5) ** 2) / 8 - s.entropy, 3e-11);
    check('  K–S', c.ks === v.reduce((most, x, i) => Math.max(most, Math.abs(i / 2e5 - normal.cdf(x))), 0), c.ks);
    let above = 0;
    for (let i = 0; i < 2e5; i++) { const [a, b] = [Math.max(6, v[i]), v[i + 1]]; if (b > a) above += (b - a) / (b - v[i]) * (a + b) / 2 / 2e5; }
    near('  the mean above 6', tailStats(D, 6, NaN).above, above / D.sf(6), 1e-12);
  }
  /* a kernel density by its table: the same, wherever it is asked, and it asks for itself a few times in each panel */
  for (const [name, spec] of [['kernels', given('kde', many)], ['kernels of ln x', given('kde', many, { log: true })], ['kernels far apart', given('kde', data, { bw: 0.1 })], ['kernels moved and cut', { ...given('kde', many), shift: 5, trunc: { lo: 7, hi: 14 } }],
    ['kernels in a mixture', { family: 'mixture', parts: [{ w: 1, letter: 'A', spec: given('kde', many) }, { w: 2, letter: 'B', spec: N(9, 2) }] }]]) {
    const D = make(spec);
    const [lo, hi] = [D.quantile(1e-9) - 1, D.isf(1e-9) + 1];
    const xs = Array.from({ length: 600 }, (_, i) => lo + (hi - lo) * i / 599).concat(D.support.filter(Number.isFinite));
    const own = Object.fromEntries(['pdf', 'logpdf', 'cdf', 'sf'].map((f) => [f, xs.map((x) => D[f](x))]));
    let asked = 0;
    const K = D.parts ? D.parts[0].D : D;
    for (const f of ['pdf', 'logpdf', 'cdf', 'sf']) { const real = K[f]; K[f] = (x) => { asked++; return real(x); }; }
    const T = tabulated(D, 1e6);
    const off = Object.keys(own).map((f) => { const most = f === 'logpdf' ? 1 : Math.max(...own[f]); return Math.max(...xs.map((x, i) => { const v = T[f](x); return v === own[f][i] ? 0 : Math.abs(v - own[f][i]) / most; })); });
    check(`${name} from a table: the same`, off.every((v) => v < 1e-9), JSON.stringify(off));
    /* and it is that at ten thousand values more of each function: in a gap, and where there are no kernels, a sum is short */
    for (let i = 0; i < 1e4; i++) for (const f of ['pdf', 'logpdf', 'cdf', 'sf']) T[f](lo + (hi - lo) * i / 1e4);
    const most = { kernels: 5000, 'kernels of ln x': 5000, 'kernels in a mixture': 10000 }[name];
    if (most) check('  for a tenth of the sums and less', asked < most, asked);
    check('  and for a few it is as it was', tabulated(D, 50) === D);
  }
  /* a gap between two curves is largest anywhere, not where one looks first */
  {
    const [D, Q] = [make(given('kde', data, { bw: 0.4 })), make(N(4, 2))];
    let most = 0;
    for (let x = -5; x < 35; x += 1e-3) most = Math.max(most, Math.abs(D.cdf(x) - Q.cdf(x)));
    const { ks } = compare(D, Q);
    check('the largest gap between a kernel density and a normal', ks >= most && ks < most + 1e-7, `${ks} vs ${most}`);
  }

  /* one compared with itself, or with one next to it */
  for (const [name, spec] of [['a normal', N(4, 2)], ['a gamma without bound at 0', { family: 'gamma', params: { k: 0.3, theta: 10 } }], ['kernels', given('kde', data)], ['tied values', given('interpolated', [1, 2, 2, 2, 3])], ['a count', { family: 'poisson', params: { lambda: 5 } }]]) {
    const { overlap, ks, wasserstein, hellinger, klXY } = compare(make(spec), make(spec));
    check(`${name} and itself: nothing apart`, close(overlap, 1, 1e-11) && [ks, wasserstein, hellinger, klXY].every((v) => v === 0), JSON.stringify([overlap, ks, wasserstein, hellinger, klXY]));
  }
  /* the same by another name: nothing apart, and nothing made of the rounding they differ by */
  {
    const [X, Y] = [make({ family: 'gamma', params: { k: 1, theta: 2 } }), make({ family: 'exponential', params: { lambda: 0.5 } })];
    check('  a gamma with a shape of 1 and an exponential differ by their rounding', [0.3, 1, 2.2, 7].some((x) => X.cdf(x) !== Y.cdf(x) || X.logpdf(x) !== Y.logpdf(x)));
    let asked = 0;
    for (const D of [X, Y]) for (const f of ['logpdf', 'cdf', 'sf']) { const real = D[f]; D[f] = (x) => { asked++; return real(x); }; }
    const { overlap, ks, wasserstein, hellinger, klXY, klYX } = compare(X, Y);
    check('  nothing apart', close(overlap, 1, 1e-14) && [ks, wasserstein, hellinger, klXY, klYX].every((v) => v === 0), JSON.stringify([overlap, ks, wasserstein, hellinger, klXY, klYX]));
    check('  in few evaluations', asked < 20000, asked);
  }
  /* two of a kernel density: what their curves are apart is looked for no further than its rounding */
  {
    const K = make(given('kde', many));
    let asked = 0;
    const real = K.cdf;
    K.cdf = (x) => { asked++; return real(x); };
    compare(K, K);
    check('  a kernel density and itself, in few sums', asked < 3000, asked);
  }
  /* counts so far apart that the one's probabilities are too small for a number where the other's are not */
  for (const [a, b] of [[1, 760], [3, 5000]]) {
    exactly(`Poissons of ${a} and ${b}`, { family: 'poisson', params: { lambda: a } }, { family: 'poisson', params: { lambda: b } }, { klXY: a * Math.log(a / b) + b - a, klYX: b * Math.log(b / a) + a - b, overlap: 0, hellinger: 1, pLess: 1 }, 1e-10);
  }
  exactly('a count that goes on past the other', { family: 'poisson', params: { lambda: 1 } }, { family: 'binomial', params: { n: 5, p: 0.3 } }, { klXY: Infinity });
  /* a long comparison is known for one, and the page's worker makes of it what the page would */
  {
    const long = (x, y) => compareEffort(make(x), make(y)) > COMPARE_LONG;
    const large = given('interpolated', Array.from({ length: 60000 }, (_, i) => i * i));
    same('which comparisons are long', [
      long(large, N(0, 1)), long(N(0, 1), { family: 'mixture', parts: [{ w: 1, letter: 'A', spec: N(0, 1) }, { w: 1, letter: 'B', spec: large }] }), long(of20000, { family: 'poisson', params: { lambda: 1e6 } }), long({ ...large, method: 'ecdf' }, N(0, 1)),
      long({ ...large, method: 'kde' }, N(0, 1)), long(of20000, N(6000, 60)), long(given('interpolated', many), given('kde', many)), long(steps3, { family: 'cauchy', params: { x0: 0, gamma: 1 } }), long(given('ecdf', [1, 1e9]), N(0, 1)),
    ], [true, true, true, true, false, false, false, false, false]);
    const [x, y] = [given('interpolated', [1, 2, 2, 2, 3]), N(2, 1)];
    same('  the job', runJobHere('compare', { x, y }), compare(make(x), make(y)));
  }
  exactly('two normals a thousandth apart', N(0, 1), N(1e-3, 1), { hellinger: Math.sqrt(-Math.expm1(-1e-6 / 8)), wasserstein: 1e-3, klXY: 5e-7, overlap: 1 - 2 * (Phi(5e-4) - 0.5) }, 1e-7);
  {
    const { hellinger, klXY, klYX } = compare(make(N(0, 1)), make(N(1e-7, 1)));
    check('  a ten-millionth apart: their digits are kept', [[hellinger, 1e-7 / Math.sqrt(8)], [klXY, 5e-15], [klYX, 5e-15]].every(([v, w]) => close(v, w, 1e-5)), JSON.stringify([hellinger, klXY, klYX]));
  }

  /* what one is worth beside another that ends at the same place, where its density is nothing */
  {
    const triangle = { family: 'triangular', params: { a: 5, c: 5.5, b: 6 } };
    const beta = (alpha, beta, lo = 0, hi = 1) => ({ family: 'beta', params: { alpha, beta, lo, hi } });
    exactly('a uniform and a triangle on one interval', U(5, 6), triangle, { klXY: 1 - Math.LN2, klYX: Math.LN2 - 0.5 });
    exactly('  on 0.1 to 0.3 and on 0.1 to 0.1 + 0.2', U(0.1, 0.3), { family: 'triangular', params: { a: 0.1, c: 0.2, b: 0.1 + 0.2 } }, { klXY: 1 - Math.LN2, klYX: Math.LN2 - 0.5 }, 1e-7);
    exactly('  and on 0.1 to 0.1 + 0.2 and on 0.1 to 0.3', U(0.1, 0.1 + 0.2), { family: 'triangular', params: { a: 0.1, c: 0.2, b: 0.3 } }, { klXY: 1 - Math.LN2, klYX: Math.LN2 - 0.5 }, 1e-7);
    exactly('two betas', beta(2, 3), beta(3, 2), { klXY: 0.5, klYX: 0.5 });
    exactly('a uniform and a beta', U(0, 1), beta(5, 1), { klXY: 4 - Math.log(5), klYX: Math.log(5) - 0.8 });
    exactly('joined values and a beta', given('interpolated', [0, 0.25, 0.5, 0.75, 1]), beta(2, 2), { klXY: 2 - Math.log(6) });
    exactly('one that goes on past the other', U(0, 3), U(0, 2), { klXY: Infinity, klYX: Math.log(1.5) });
    exactly('  into a gap of its own', U(0, 11), { family: 'mixture', parts: [{ w: 1, letter: 'A', spec: U(0, 1) }, { w: 1, letter: 'B', spec: U(10, 11) }] }, { klXY: Infinity });
    /* two triangles side by side: at 1, between them, there is nothing, and no probability of being there */
    const both = { family: 'mixture', parts: [{ w: 1, letter: 'A', spec: { family: 'triangular', params: { a: 0, c: 0.5, b: 1 } } }, { w: 1, letter: 'B', spec: { family: 'triangular', params: { a: 1, c: 1.5, b: 2 } } }] };
    exactly('  but not into a single point', U(0, 2), both, { klXY: 1 - Math.LN2 });
    /* with next to nothing below the point, the nodes come to it exactly */
    {
      const [d, L] = [1e-8, 0.9 + 1e-8];
      const f = (t) => t - t * Math.log(2 * t);
      exactly('  nor where a value is that point', U(1 - d, 1.9), both, { klXY: (f(d) + 2 * f(0.5) - f(0.1)) / L - Math.log(L) });
    }
  }
  /* and one whose tail is too heavy for the other: E[x^2] of a normal's, E[e^-x] of a Gumbel's */
  {
    const t = (nu) => ({ family: 'studentt', params: { nu, mu: 0, sigma: 1 } });
    const gumbel = (beta) => ({ family: 'gumbel', params: { mu: 0, beta } });
    const logistic = { family: 'logistic', params: { mu: 0, s: 1 } };
    const heavy = { family: 'mixture', parts: [{ w: 1, letter: 'A', spec: N(0, 1) }, { w: 0.01, letter: 'B', spec: t(1.5) }] };
    const [diGamma, lnGamma] = [-10.4237549404110768, 2.2527126517342059];   // at 0.1
    exactly('three degrees of freedom and a normal', t(3), N(0, 1), { klXY: -(2 * (2 * Math.LN2 - 1) + Math.log(Math.sqrt(3) * Math.PI / 2)) + 1.5 + Math.log(2 * Math.PI) / 2 });
    exactly('  two', t(2), N(0, 1), { klXY: Infinity });
    exactly('  one', { family: 'cauchy', params: { x0: 0, gamma: 1 } }, N(0, 1), { klXY: Infinity, klYX: Math.log(Math.PI) - 0.5 * Math.log(2 * Math.PI) - 0.5 + 0.53345317984413483 });
    exactly('  a hundredth of a mixture', heavy, N(0, 1), { klXY: Infinity });
    exactly('  a tail on the right alone', pareto10(1.5), N(0, 1), { klXY: Infinity });
    exactly('  one that goes past the squares a number can hold, and has a mean of them', { family: 'lognormal', params: { mu: 0, sigma: 10.5 } }, N(0, 1), { klXY: Math.exp(220.5) / 2 });
    exactly('a logistic and a Gumbel twice as wide', logistic, gumbel(2), { klXY: -2 + Math.LN2 + Math.PI / 2 });
    exactly('  as wide', logistic, gumbel(1), { klXY: Infinity });
    exactly('a uniform from 0 and one that falls as exp(−1/x) there', U(0, 1), { family: 'invgamma', params: { alpha: 1, beta: 1 } }, { klXY: Infinity });
    /* and where that is the end of a part, and not of the whole */
    {
      const [left, right] = [U(-1, 0), U(0, 1)];
      const beside = (spec) => ({ family: 'mixture', parts: [{ w: 1, letter: 'A', spec: left }, { w: 1, letter: 'B', spec }] });
      exactly('  within a mixture', beside(right), beside({ family: 'invgamma', params: { alpha: 1, beta: 1 } }), { klXY: Infinity });
    }
    exactly('a gamma whose values near 0 are too small for a number', { family: 'gamma', params: { k: 0.1, theta: 1 } }, { family: 'gamma', params: { k: 2, theta: 1 } }, { klXY: -1.9 * diGamma - lnGamma });
  }
  /* and the one way round what the other is */
  const kinds = { normal: N(4, 2), lognormal: { family: 'lognormal', params: { mu: 1.4, sigma: 0.8 } }, joined: given('interpolated', data), bins: given('histogram', data, { bins: 10 }), kernels: given('kde', data), table: steps([[0, 0], [1, 0.4], [9, 0.4], [10, 1]]), mixed: { family: 'mixture', parts: [{ w: 1, letter: 'A', spec: N(0, 1) }, { w: 2, letter: 'B', spec: N(12, 1) }] } };
  const names = Object.keys(kinds);
  names.forEach((a, i) => names.slice(i + 1).forEach((b) => {
    const [c, d] = [compare(make(kinds[a]), make(kinds[b])), compare(make(kinds[b]), make(kinds[a]))];
    check(`${a} and ${b}: either way round`, close(c.pGreater, d.pLess, 1e-9) && close(c.pGreater + c.pLess, 1, 1e-9) && close(c.klXY, d.klYX, 1e-9) && close(c.overlap, d.overlap, 1e-9) && close(c.wasserstein, d.wasserstein, 1e-9) && close(c.ks, d.ks, 1e-9), JSON.stringify([c, d]));
  }));

  /* the shortest interval */
  const shortest = (spec, cover) => shortestInterval(make(spec), cover).map((v) => +v.toPrecision(9));
  const apart = (w1, w2) => ({ family: 'mixture', parts: [{ w: w1, letter: 'A', spec: U(0, 1) }, { w: w2, letter: 'B', spec: U(10, 11) }] });
  same('the shortest interval: a part of its own', [shortest(apart(1, 1), 0.5), shortest(apart(2, 3), 0.6), shortest(apart(3, 2), 0.6)], [[0, 1], [10, 11], [0, 1]]);
  same('  past the flat stretch of a table', shortest(steps([[0, 0], [1, 0.4], [9, 0.4], [10, 1]]), 0.6), [9, 10]);
  same('  one value that has enough', shortest(given('interpolated', [1, 2, 2, 2, 3, 9]), 0.4), [2, 2]);
  same('  as short as the central one: that one', [shortest(U(0, 1), 0.9), shortest(N(0, 1), 0.95)], [[0.05, 0.95], [-1.95996398, 1.95996398]]);
  /* of three thousand joined values, no shorter one from or to any of them; as they are, turned about, and rounded,
     with values by themselves everywhere */
  const rounded = many.map((x) => +x.toPrecision(3));
  for (const [name, data] of [['as they are', many], ['turned about', many.map((x) => 30 - x)], ['in three digits', rounded], ['in three digits, turned about', rounded.map((x) => 30 - x)]]) {
    const D = make(given('interpolated', data));
    const before = (x) => (D.masses ? D.cdfLeft(x) : D.cdf(x));
    for (const cover of [0.006, 0.02, 0.12, 0.31, 0.5, 0.77]) {
      let least = Infinity;
      for (const x of new Set(data)) {
        if (before(x) + cover <= 1) least = Math.min(least, D.quantile(before(x) + cover) - x);
        if (D.cdf(x) >= cover) least = Math.min(least, x - D.quantile(D.cdf(x) - cover));
      }
      const [a, b] = shortestInterval(D, cover);
      check(`  the shortest ${+(100 * cover).toFixed(1)} % of three thousand values ${name}`, b - a <= least + 1e-12 && D.cdf(b) - before(a) >= cover - 1e-12, `${b - a} vs ${least}, ${D.cdf(b) - before(a)}`);
    }
  }
}
function pareto10(alpha) { return { family: 'pareto', params: { alpha, xm: 1 } }; }

console.log(`\n${checks - failed} of ${checks} checks passed`);
process.exitCode = failed ? 1 : 0;
