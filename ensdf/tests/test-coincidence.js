#!/usr/bin/env node
/*
  ensdf.html: the gamma rays of a decay that come together, and how often.

      node ensdf/tests/test-coincidence.js

  ensdf-coincidence.js follows a scheme (ensdf-scheme.js) down its levels and
  says in how many of 100 decays two of its gamma rays are both given off.
  Four parts, none of which needs a browser:

    1. A made-up decay of four levels, whose pairs are worked out by hand:
       the ways down, conversion, an isomer on the way, and what a file may
       leave out -- a coefficient, an intensity.
    2. Real decays thrown by dice: each decay begun at a level and followed
       down, transition by transition, the pairs it gives counted. The
       figures of the module are to be the ones counted.
    3. Well-known decays of the release under ensdf/data/, by name.
    4. All of the release: no pair more often than either of its rays, the
       same rays with one another as a drawing picks out, and in a moment.

  Exit status 0 when every check passes.
*/
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const S = require(path.join(ROOT, 'ensdf/js/ensdf-scheme.js'));
const CO = require(path.join(ROOT, 'ensdf/js/ensdf-coincidence.js'));

let checks = 0;
const failures = [];
function check(label, got, want) {
  checks++;
  const ok = typeof want === 'function' ? want(got) : JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failures.push(label);
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : `: ${JSON.stringify(got)}${typeof want === 'function' ? '' : ` (expected ${JSON.stringify(want)})`}`}`);
}

/* The pairs in words: "500+100": 20. */
const said = (s, z) => Object.fromEntries(CO.pairs(s, z).list.map((x) => [`${s.rays[x.i].e}+${s.rays[x.j].e}`, `${x.about ? '≈' : ''}${+x.p.toFixed(4)}`]));

/* ---------------------------------------------------------------- 1 */
/*
  Levels at 0, 100, 310 and 600 keV. From 600: 500 keV to 100, 40 in 100
  decays, and 290 keV to 310, 20. From 310: 210 keV to 100, 10, with half as
  many electrons, and 310 keV to 0, 5. From 100: 100 keV, 30, with as many
  electrons. So 20 leave 310, 15 of them to 100, and of 60 that leave 100
  half are seen.
*/
const LEVELS = [['0.0', '', '0+', '', ''], ['100.0', '', '2+', '', ''], ['310.0', '', '2+', '', ''], ['600.0', '', '3+', '', '']];
const RAYS = { 500: [500, '40', 3, 1, ''], 290: [290, '20', 3, 2, '0'], 210: [210, '10', 2, 1, '0.5'], 310: [310, '5', 2, 0, '0'], 100: [100, '30', 1, 0, '1.0'] };
function made({ levels = {}, rays = {}, set = {} } = {}) {
  const lv = LEVELS.map((l, i) => { const x = l.slice(); Object.entries(levels[i] || {}).forEach(([at, v]) => { x[at] = v; }); return x; });
  const all = Object.entries(RAYS).map(([e, r]) => { const x = r.slice(); Object.entries(rays[e] || {}).forEach(([at, v]) => { x[at] = v; }); return x; });
  return S.scheme({ s: 0, mode: 'B-', under: [62, 152], b: [['', '', '', '60', '', '600.0', '']],
    g: all.map(([e, i, from, , , di, mult]) => [String(e), '', i, di || '', mult || '', LEVELS[from][0]]), ...set },
  { lv, gm: all.map(([e, i, from, to, cc]) => [from, String(e), '', i, '', '', '', '', cc, '', to]) });
}
/* A coefficient of 0 for the 500 keV ray would be known: what is missing of it is too small to matter. */
const WHOLE = { '500+100': '20', '290+210': '10', '290+100': '7.5', '210+100': '5', '290+310': '5' };
check('made up: each pair as often as worked out by hand, by one way or two, the electrons left out', said(made(), 62), WHOLE);
check('... none of its rays is free of the others, no level breaks the cascade, and nothing is left open',
  (({ weak, free, open, late }) => [weak, free, open, late])(CO.pairs(made(), 62)), [0, [], [], []]);
check('a level that lives two microseconds breaks it: what leaves it does not come with what led to it', said(made({ levels: { 2: { 3: '2 US' } } }), 62), { '500+100': '20', '210+100': '5' });
check('... and is named', CO.pairs(made({ levels: { 2: { 3: '2 US' } } }), 62).late.map((l) => LEVELS[l][0]), ['310.0']);
check('... one of 0.2 microseconds does not, though it is an isomer of the database', said(made({ levels: { 2: { 3: '0.2 US', 8: 1 } } }), 62), WHOLE);
check('... an isomer of no known half-life does', Object.keys(said(made({ levels: { 2: { 8: 1 } } }), 62)), ['500+100', '210+100']);
check('a pair does not come more often than the later of its rays, where the intensities do not balance', said(made({ rays: { 310: { 1: '4' } } }), 62)['290+310'], '4');
check('a coefficient that the database does not have, of a ray where it may be large: the figure is as without electrons, and said to be about that',
  said(made({ rays: { 100: { 4: '' } } }), 62), { '500+100': '≈30', '290+100': '≈15', '210+100': '≈10', '290+210': '10', '290+310': '5' });
check('... and not of one where it cannot matter', said(made({ rays: { 290: { 4: '' }, 310: { 4: '' } } }), 26)['290+310'], '5');
check('a ray without an intensity that is the only way out of its level is counted: whatever comes there leaves by it', said(made({ rays: { 100: { 1: '' } } }), 62), WHOLE);
check('... but not from one level of spin 0 to another, where no γ ray is given off', Object.keys(said(made({ rays: { 100: { 1: '' } }, levels: { 1: { 2: '0+' } } }), 62)), ['290+210', '290+310']);
check('... nor where the file says so itself', Object.keys(said(made({ rays: { 100: { 1: '', 6: 'E0' } } }), 62)), ['290+210', '290+310']);
check('one that is not the only way out is left out, and what goes by its level is only about right',
  [said(made({ rays: { 310: { 1: '' }, 290: { 1: '6' } } }), 62), CO.pairs(made({ rays: { 310: { 1: '' } } }), 62).open.length], [{ '500+100': '20', '210+100': '5', '290+210': '≈4', '290+100': '≈3' }, 1]);
check('... and so with an intensity that is only a limit, where it matters', [said(made({ rays: { 310: { 5: 'LT' }, 290: { 1: '6' } } }), 62)['290+210'], said(made({ rays: { 310: { 1: '0.1', 5: 'LT' }, 290: { 1: '6' } } }), 62)['290+210']], ['≈4', '4']);
check('relative intensities give pairs in the same measure', said(made({ set: { grel: 1 } }), 62), WHOLE);
check('... and those that compare only the rays of one level give none', CO.pairs(made({ set: { grel: 2 } }), 62), { list: [], weak: 0, free: [], open: [], late: [] });
check('a pair of less than one decay in a million is counted and not listed', [said(made({ rays: { 290: { 1: '0.0001' } } }), 62), CO.pairs(made({ rays: { 290: { 1: '0.0001' } } }), 62).weak], [{ '500+100': '20', '210+100': '5' }, 3]);
check('a ray that others come with in less than one in a hundred of its decays is free of them: 100 keV, where little leads to it',
  ((s) => CO.pairs(s, 62).free.map((i) => s.rays[i].e))(made({ rays: { 500: { 1: '0.1' }, 290: { 1: '0.1' }, 210: { 1: '0.1' } } })), [100]);

/* ---------------------------------------------------------------- 2 */
const DIR = path.join(ROOT, 'ensdf/data/260901/a');
const files = new Map();
const FILES = fs.readdirSync(DIR).filter((f) => f.endsWith('.js'));
function file(a) {
  if (!files.has(a)) {
    let got = null;
    new Function('KVOT_ENSDF_DATA', fs.readFileSync(path.join(DIR, `${String(a).padStart(3, '0')}.js`), 'utf8'))((id, part, payload) => { got = payload; });
    files.set(a, got);
  }
  return files.get(a);
}
const daughterOf = (rad) => (FILES.includes(`${String(rad.under[1]).padStart(3, '0')}.js`) ? file(rad.under[1]).nuc[rad.under[0]] : null);
const schemeOf = (rad) => S.scheme(rad, daughterOf(rad));
const setOf = (a, z, dsid) => file(a).nuc[z].rad.find((r) => r.dsid.startsWith(dsid));

/* The same row of numbers at every run (mulberry32). */
function dice(seed) {
  let a = seed;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/*
  A scheme whose intensities balance, made of a real one: each level is fed
  by as much as leaves it over what comes to it, and each ray given off as
  often as that makes it. Then decays, one by one: a level picked by its
  share, a transition out of it by its part, and dice again for whether it
  gives its ray or an electron.
*/
function thrown(s, times, seed) {
  const seen = s.rays.map((r) => r.i > 0 && !r.upper), T = s.rays.map((r, i) => (seen[i] ? r.i * (1 + (r.cc > 0 ? r.cc : 0)) : 0));
  const leaves = s.levels.map((l) => l.out.reduce((t, i) => t + T[i], 0));
  const comes = s.levels.map((l) => l.in.reduce((t, i) => t + T[i], 0));
  const feed = s.levels.map((l, i) => Math.max(0, leaves[i] - comes[i]));
  const sum = feed.reduce((t, v) => t + v, 0), here = feed.map((v) => 100 * v / sum);
  const rays = s.rays.map((r) => ({ ...r }));
  for (let l = s.levels.length - 1; l >= 0; l--) for (const i of s.levels[l].out) if (seen[i]) { rays[i].i = here[l] * s.rays[i].i / leaves[l]; here[rays[i].to] += here[l] * T[i] / leaves[l]; }
  const roll = dice(seed), count = new Map();
  const pick = (list, weight, total) => { let x = roll() * total; for (const i of list) { x -= weight(i); if (x < 0) return i; } return list[list.length - 1]; };
  const levels = s.levels.map((l, i) => i), ways = s.levels.map((l) => l.out.filter((i) => seen[i]));
  for (let n = 0; n < times; n++) {
    let at = pick(levels, (i) => feed[i], sum), given = [];
    while (ways[at].length) {
      const i = pick(ways[at], (j) => T[j], leaves[at]);
      if (roll() < s.rays[i].i / T[i]) { for (const g of given) { const key = g * 10000 + i; count.set(key, (count.get(key) || 0) + 1); } given.push(i); }
      at = s.rays[i].to;
      if (s.levels[at].late) given = [];
    }
  }
  return { balanced: { ...s, rays }, count };
}
{
  const TIMES = 200000, far = [];
  let compared = 0, worst = 0;
  const sets = [[152, 63, '152EU EC DECAY (13'], [152, 63, '152EU B- DECAY (13'], [133, 56, '133BA EC DECAY'], [214, 83, '214BI B- DECAY'], [166, 67, '166HO B- DECAY (1.20'], [110, 47, '110AG B- DECAY (24'], [177, 71, '177LU B- DECAY (16'], [99, 42, '99MO B- DECAY']];
  sets.forEach(([a, z, dsid], n) => {
    const rad = setOf(a, z, dsid), s = schemeOf(rad), { balanced, count } = thrown(s, TIMES, 1000 + n);
    /* Rays without an intensity are not thrown, and pairs of them not compared. */
    for (const { i, j, p } of CO.pairs(balanced, rad.under[0]).list) {
      if (!(s.rays[j].i > 0) || p < 0.05) continue;
      const got = 100 * (count.get(i * 10000 + j) || 0) / TIMES, sigma = Math.sqrt(p * Math.max(0.01, 100 - p) / TIMES);
      compared += 1;
      const off = Math.abs(got - p) / sigma;
      worst = Math.max(worst, off);
      if (off > 5) far.push(`${dsid}: ${s.rays[i].e} + ${s.rays[j].e}: ${p.toFixed(4)}, thrown ${got.toFixed(4)}`);
    }
  });
  console.log(`      ${compared} pairs of ${sets.length} decays thrown ${TIMES.toLocaleString('en')} times each: the furthest off by ${worst.toFixed(1)} standard deviations`);
  check('thrown by dice, the pairs of 152Eu, 133Ba, 214Bi, 166mHo, 110mAg, 177mLu and 99Mo come as often as worked out', [compared > 500, far], [true, []]);
}

/* ---------------------------------------------------------------- 3 */
const pairOf = (a, z, dsid, e1, e2) => {
  const rad = setOf(a, z, dsid), s = schemeOf(rad), got = CO.pairs(s, rad.under[0]);
  const at = (e) => s.rays.findIndex((r) => Math.abs(r.e - e) < 0.1);
  const x = got.list.find((p) => p.i === at(e1) && p.j === at(e2));
  return x ? `${x.about ? '≈' : ''}${x.p.toFixed(2)}` : null;
};
check('60Co: after nearly every 1173 keV comes one of 1332 keV', pairOf(60, 27, '60CO B- DECAY (1925', 1173.2, 1332.5), '99.85');
check('152Eu: 1408 + 121.8 keV: 20.87 × 1/(1 + 1.155), the rest of the 121.8 keV transitions giving electrons', [pairOf(152, 63, '152EU EC DECAY (13', 1408, 121.8), (20.87 / 2.155).toFixed(2)], ['9.68', '9.68']);
check('... and 778.9 + 344.3 keV after its β⁻ decay', pairOf(152, 63, '152EU B- DECAY (13', 778.9, 344.3), '12.43');
check('133Ba: 356.0 + 81.0 keV', pairOf(133, 56, '133BA EC DECAY', 356.0, 81.0), '22.96');
check('134Cs: 795.9 + 604.7 keV', pairOf(134, 55, '134CS B- DECAY (2', 795.9, 604.7), '84.95');
check('57Co: 122.1 + 14.4 keV, of which one in ten gives a ray', pairOf(57, 27, '57CO EC DECAY', 122.1, 14.4), '8.95');
check('99Mo: 739.5 + 140.5 keV by way of 40.6 keV, though the file has no intensity for 140.5 keV', [pairOf(99, 42, '99MO B- DECAY', 739.5, 140.5), pairOf(99, 42, '99MO B- DECAY', 739.5, 181.1)], ['4.54', '6.05']);
const freeOf = (a, z, dsid, n) => { const rad = setOf(a, z, dsid), s = schemeOf(rad), got = CO.pairs(s, rad.under[0]); return [got.list.length, got.free.slice(0, n).map((i) => s.rays[i].e)]; };
check('137Cs: no two of its γ rays come together', freeOf(137, 55, '137CS B- DECAY', 9), [0, [661.657, 283.5]]);
check('57Co: 136.5 keV is as good as free of the others', freeOf(57, 27, '57CO EC DECAY', 1)[1], [136.47356]);
check('241Am: 59.5 and 26.3 keV too', freeOf(241, 95, '241AM A DECAY', 2)[1], [59.5409, 26.3446]);
check('99Mo: the isomer 99mTc breaks the cascade', (() => { const rad = setOf(99, 42, '99MO B- DECAY'), s = schemeOf(rad); return CO.pairs(s, 43).late.map((l) => s.levels[l].text); })(), ['142.6836']);

/* ---------------------------------------------------------------- 4 */
{
  const took = process.cpuUsage();
  let sets = 0, listed = 0, about = 0, own = 0, most = 0;
  const over = [], differ = [];
  const cc = [];
  for (const f of FILES) {
    const d = file(parseInt(f, 10));
    for (const [z, det] of Object.entries(d.nuc)) {
      for (const g of det.gm || []) { const e = parseFloat(g[1]), v = parseFloat(g[8]); if (e > 0 && v > 0 && z >= 10) cc.push([v, CO.mostOf(e, +z)]); }
      for (const rad of det.rad || []) {
        if (!rad.under || rad.mode === 'SF' || (rad.g || []).length < 2) continue;
        const s = schemeOf(rad), t0 = process.cpuUsage(), got = CO.pairs(s, rad.under[0]), t = process.cpuUsage(t0);
        own += t.user; most = Math.max(most, t.user);
        sets += 1; listed += got.list.length;
        for (const x of got.list) {
          if (x.about) about += 1;
          const [r, q] = [s.rays[x.i], s.rays[x.j]];
          if (!(x.p > 0) || x.p > r.i * (1 + 1e-12) || (q.i > 0 && x.p > q.i * (1 + 1e-12)) || r.to < q.from) over.push(`${rad.dsid}: ${r.e} + ${q.e}`);
        }
        /* The rays a drawing leaves in full when one is pointed at are the ones it is listed with, where the file has an intensity for each. */
        if (rad.grel !== 2 && s.rays.length < 60 && s.rays.every((r) => r.i > 0 && !r.upper) && got.weak === 0) {
          const with_ = s.rays.map(() => new Set());
          for (const x of got.list) { with_[x.i].add(x.j); with_[x.j].add(x.i); }
          s.rays.forEach((r, i) => { const c = S.cascade(s, i), all = new Set([...c.before, ...c.after]); if (all.size !== with_[i].size || [...all].some((j) => !with_[i].has(j))) differ.push(`${rad.dsid}: ${r.e}`); });
        }
      }
    }
  }
  const cpu = process.cpuUsage(took);
  console.log(`      ${listed.toLocaleString('en')} pairs in ${sets.toLocaleString('en')} data sets, ${(100 * about / listed).toFixed(0)} % of them only about right; ${(own / 1e6).toFixed(1)} s of the processor's time, ${(most / 1000).toFixed(0)} ms at most for one (${(cpu.user / 1e6).toFixed(1)} s in all)`);
  check('the release: no pair comes more often than either of its rays, and the later ray never leaves a level over the one the first ends in', over.slice(0, 5), []);
  check('... and a ray is listed with those that the drawing leaves in full when it is pointed at', differ.slice(0, 5), []);
  check('... in the 2,772 data sets of more than one γ ray that is not fission’s', [sets, listed], [2772, 394955]);
  check('... none takes a quarter of a second', most < 250000, true);
  /* It is to tell where one may matter: a twentieth or more. */
  const large = cc.filter((x) => x[0] >= 0.05), told = cc.filter((x) => x[1] >= 0.05);
  const share = (list, of) => +(100 * list.length / of.length).toFixed(1);
  console.log(`      ${cc.length.toLocaleString('en')} adopted conversion coefficients: of those of a twentieth or more ${share(large.filter((x) => x[1] < 0.05), large)} % are taken for less, and of those taken for so much ${share(told.filter((x) => x[0] < 0.02), told)} % are under a fiftieth`);
  check('where a missing conversion coefficient may matter: of the adopted ones that do, not two in a hundred are taken for too small to, and nine in ten of the others are near it',
    [share(large.filter((x) => x[1] < 0.05), large) < 2, share(told.filter((x) => x[0] < 0.02), told) < 10, large.length > 20000], [true, true, true]);
}

console.log(`\n${checks - failures.length} of ${checks} checks pass`);
if (failures.length) {
  console.log('FAILED:\n  ' + failures.join('\n  '));
  process.exitCode = 1;
}
