#!/usr/bin/env node
/*
  ensdf.html: the reader, the chain and the release on the site.

      node ensdf/tests/test-parse.js

  Four parts:

    1. Field reading: NUCIDs, numbers, uncertainties, half-lives, level
       energies, continuation fields, decay modes, XREF -- each against what
       the ENSDF manual says the record means.
    2. A small hand-made data set with an isomer, a decay that feeds it
       through a cascade, and a level beside the isomer that the XREF says is
       not it: the case 212Pb/212Bi taught. Another whose data sets are of
       one state, of two together or of none that is listed. And small ones
       that each leave out something the energy per decay needs, with the
       energies worked out by hand.
    3. fixture/ensdf.003 (A = 3 from the 2026-09-01 release) read end to end.
    4. The release under ensdf/data/: the isomer feedings that are
       known well (234Th, 99Mo, 137Cs, 239Pu), whole decay chains, and a
       cross-check of every branch against the ICRP Publication 107 data in
       resources/js/rndecaydata.js.

  Exit status 0 when every check passes.
*/
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const P = require(path.join(ROOT, 'ensdf/js/ensdf-parse.js'));
const C = require(path.join(ROOT, 'ensdf/js/ensdf-core.js'));

let checks = 0;
const failures = [];
function check(label, got, want) {
  checks++;
  const ok = typeof want === 'function' ? want(got) : JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failures.push(label);
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : `: ${JSON.stringify(got)}${typeof want === 'function' ? '' : ` (expected ${JSON.stringify(want)})`}`}`);
}
const near = (x, tol) => (v) => Math.abs(v - x) <= tol;
/* Milliseconds this program itself has worked since: what else the computer is doing is no fault of the page's. */
const worked = (since) => { const c = process.cpuUsage(since); return (c.user + c.system) / 1000; };

/* ---------------------------------------------------------------- 1 */
check('NUCID 60CO', P.parseNucid(' 60CO'), { a: 60, z: 27 });
check('NUCID of the neutron', P.parseNucid('  1NN'), { a: 1, z: 0 });
check('NUCID with Z - 100 in the element columns', P.parseNucid('29820'), { a: 298, z: 120 });
check('NUCID of a mass chain is not a nuclide', P.parseNucid(' 60  '), null);
check('number in parentheses (deduced) keeps its value', P.num('(198)'), 198);
check('0+X is not a number', P.num('0+X'), NaN);
check('uncertainty in the last digits', P.uncertainty('2822.81', '21').abs, near(0.21, 1e-12));
check('uncertainty of an exponent value', P.uncertainty('1.51E+6', '4').abs, near(0.04e6, 1e-6));
check('asymmetric uncertainty', P.uncertainty('0.28', '+21-14'), (u) => Math.abs(u.plus - 0.21) < 1e-12 && Math.abs(u.minus - 0.14) < 1e-12);
check('qualifier uncertainty', P.uncertainty('35', 'LT'), { q: 'LT' });
check('half-life in days', P.halfLife('1925.28 D').s, near(1925.28 * 86400, 1e-6));
check('half-life with a lower-case unit', P.halfLife('15.2 min').s, near(912, 1e-9));
check('STABLE', P.halfLife('STABLE'), (h) => h.stable && h.s === Infinity);
check('a width becomes a half-life', P.halfLife('92 KEV'), (h) => h.width && Math.abs(h.s - 6.582119569e-16 * Math.LN2 / 92e3) < 1e-30);
check('? is no half-life', P.halfLife('?').s, null);
check('level energy 0+X', P.levelEnergy('0+X'), { n: 0, x: 'X' });
check('level energy SN+120', P.levelEnergy('SN+120'), { n: 120, x: 'SN' });
check('level energy X alone', P.levelEnergy('X'), { n: 0, x: 'X' });
const modes = (t) => P.contFields(t).map(P.modeFromField).filter(Boolean);
check('%B-=100', modes('%B-=100'), [['B-', '=', '100', '']]);
check('%EC+%B+ with a reference', modes('%EC+%B+=56.3 20 (1977JA04)$%B- EQ 43.7 20 (1977JA04)'), [['EC+B+', '=', '56.3', '20'], ['B-', '=', '43.7', '20']]);
check('%A<1.0E-4 and %IT AP 10', modes('%A<1.0E-4 $ %IT AP 10'), [['A', '<', '1.0E-4', ''], ['IT', 'AP', '10', '']]);
check('%SF=? has no percentage', modes('%SF=?'), [['SF', '=', '?', '']]);
check('moments beside the modes are not modes', modes('MOMM1=+3.799 8 $ MOME2=+0.44 5 $ %B-=100'), [['B-', '=', '100', '']]);
const shift = (m) => { const s = P.modeShift(m); return s && [s.dz, s.dn, s.fission]; };
check('beta-minus shift', shift('B-'), [1, -1, false]);
check('beta-delayed two-neutron shift', shift('B-2N'), [1, -3, false]);
check('beta-delayed alpha shift', shift('B-A'), [-1, -3, false]);
check('EC-delayed proton shift', shift('ECP'), [-2, 1, false]);
check('EC+B+ shift', shift('EC+B+'), [-1, 1, false]);
check('alpha shift', shift('A'), [-2, -2, false]);
check('14C cluster shift', shift('14C'), [-6, -8, false]);
check('34Si cluster shift', shift('34SI'), [-14, -20, false]);
check('fission has no daughter', shift('SF'), [0, 0, true]);
check('double beta-minus', shift('2B-'), [2, -2, false]);
const pcts = (list) => P.branchesOf(list).map((b) => [b.mode, b.pct]);
check('delayed neutrons come out of the beta branch', pcts([['B-', '=', '100', ''], ['B-N', '=', '86.3', ''], ['B-2N', '=', '4.1', '']]).map(([m, p]) => [m, +p.toFixed(6)]), [['B-', 9.6], ['B-N', 86.3], ['B-2N', 4.1]]);
check('%EC and %B+ given apart are one branch', pcts([['EC', '=', '60', ''], ['B+', '=', '40', '']]), [['EC+B+', 100]]);
check('%EC beside %EC+%B+ is not counted twice', pcts([['EC+B+', '=', '100', ''], ['B+', '=', '90', ''], ['ECP', '=', '1', '']]), [['EC+B+', 99], ['ECP', 1]]);
check('XREF letters', [...P.parseXref('ABC').items.keys()], ['A', 'B', 'C']);
check('XREF with an energy', P.parseXref('A(238.6)B').items.get('A'), '238.6');
check('XREF + means every data set', P.parseXref('+').all, true);
check('XREF -(AB) excludes', [...P.parseXref('-(AB)').except], ['A', 'B']);
check('NDS pair 99.9826(6)', P.ndsPair(99.9826, 0.0006), ['99.9826', '6']);
check('NDS pair keeps two digits up to 25', P.ndsPair(2.13, 0.20), ['2.13', '20']);
check('NDS pair rounds 28 to 3', P.ndsPair(0.1188, 0.028), ['0.12', '3']);
check('spins that can be the same: one of several, with the parity of them all or with none given, in brackets of any kind',
  [['(7/2+)', '7/2+,9/2+'], ['(3)', '(3-,4-)'], ['(3,4)-', '4-'], ['[1/2+]', '1/2+'], ['11/2(-)', '11/2-']].map(([p, q]) => P.sameSpin(p, q)), [true, true, true, true, true]);
check('... that cannot: another spin, or the other parity', [['(11/2-)', '(7/2-)'], ['(3+)', '(3-,4-)'], ['(3,4)-', '4+']].map(([p, q]) => P.sameSpin(p, q)), [false, false, false]);
check('... and that nobody can tell', [['', '2+'], ['J1', '2+'], ['(|>6+)', '6+'], ['2+', undefined]].map(([p, q]) => P.sameSpin(p, q)), [null, null, null, null]);

/* ---------------------------------------------------------------- 2 */
/* Records built column by column, as the manual lays them out. */
function rec(nucid, fields) {
  const line = new Array(80).fill(' ');
  const put = (col, text) => { for (let i = 0; i < text.length; i++) line[col - 1 + i] = text[i]; };
  put(1, nucid.padStart(5, ' ').slice(0, 5));
  for (const [col, text] of fields) put(col, text);
  return line.join('');
}
const L = (nucid, e, j, t, dt, ms) => rec(nucid, [[8, 'L'], [10, e], [22, j || ''], [40, t || ''], [50, dt || ''], [78, ms || '']]);
const G = (nucid, e, ri, cc, fl) => rec(nucid, [[8, 'G'], [10, e], [22, ri || ''], [56, cc || '']]);
const text = [
  /* The parent, 100XX in this toy: ground state decays by beta-minus. */
  rec('100RU', [[10, 'ADOPTED LEVELS']]),
  L('100RU', '0.0', '0+', '10 D', '1'),
  rec('100RU', [[6, '2'], [8, 'L'], [10, '%B-=100']]),
  '',
  /* The daughter: an isomer at 100 keV, and a picosecond level at 100.4 keV
     that the XREF says was seen only in a reaction (B), not in the decay (A). */
  rec('100RH', [[10, 'ADOPTED LEVELS, GAMMAS']]),
  rec('100RH', [[8, 'X'], [9, 'A'], [10, '100RU B- DECAY']]),
  rec('100RH', [[8, 'X'], [9, 'B'], [10, '99RU(P,G)']]),
  L('100RH', '0.0', '1-', '20 H', '1'),
  rec('100RH', [[6, '2'], [8, 'L'], [10, '%EC+%B+=100']]),
  L('100RH', '100.0', '5+', '5 M', '1', 'M1'),
  rec('100RH', [[6, 'X'], [8, 'L'], [10, 'XREF=B']]),
  rec('100RH', [[6, '2'], [8, 'L'], [10, '%IT=100']]),
  G('100RH', '100.0', '100', '5.0'),
  L('100RH', '300.0', '2-'),
  rec('100RH', [[6, 'X'], [8, 'L'], [10, 'XREF=AB']]),
  G('100RH', '300.0', '100'),
  '',
  /* The decay data set: feeds 300 keV (60) and 100.4 keV (40) directly. The
     300 keV level sends 3/4 of its flux to 100.4 and 1/4 to the ground state.
     Were 100.4 taken for the isomer, 40 + 60 x 3/4 = 85 % would land there;
     it is not the isomer, so everything reaches the ground state. */
  rec('100RH', [[10, '100RU B- DECAY']]),
  rec('100RU', [[8, 'P'], [10, '0.0'], [22, '0+'], [40, '10 D'], [65, '3000']]),
  rec('100RH', [[8, 'N'], [10, '1.0'], [32, '1.0'], [42, '1.0']]),
  L('100RH', '0.0', '1-'),
  L('100RH', '100.4'),
  rec('100RH', [[8, 'B'], [22, '40']]),
  G('100RH', '100.4', '10'),
  L('100RH', '300.0', '2-'),
  rec('100RH', [[8, 'B'], [22, '60']]),
  G('100RH', '199.6', '75'),
  G('100RH', '300.0', '25'),
  '',
].join('\n');
{
  const b = P.createBuilder();
  b.addText(text);
  const { summary } = b.finish({});
  const ru = summary.nuclides.find((n) => n.z === 44 && n.a === 100);
  const rh = summary.nuclides.find((n) => n.z === 45 && n.a === 100);
  check('toy: the isomer is a state of the daughter', rh.s.length, 2);
  check('toy: the XREF keeps a neighbouring level from being taken for the isomer', ru.s[0].br, [['B-', 100, [[45, 100, 0, 1]]]]);

  /* The same set, but with the neighbouring level named in the isomer's XREF:
     now it is the isomer, and the cascade puts 40 + 60 x 0.75 = 85 % there. */
  const b2 = P.createBuilder();
  b2.addText(text.replace(`${rec('100RH', [[6, 'X'], [8, 'L'], [10, 'XREF=B']])}`, `${rec('100RH', [[6, 'X'], [8, 'L'], [10, 'XREF=A(100.4)B']])}`));
  const ru2 = b2.finish({}).summary.nuclides.find((n) => n.z === 44 && n.a === 100);
  const to = new Map(ru2.s[0].br[0][2].map(([z, a, k, f]) => [k, f]));
  check('toy: the cascade shares flux by transition intensity', [+(to.get(1) || 0).toFixed(6), +(to.get(0) || 0).toFixed(6)], [0.85, 0.15]);
}

/* What a data set is of. 100NB has a ground state, 1.5 s, and two isomers, 3.0 s
   at an energy that is not known and 12 us at 500 keV; 98ZR goes by fission. */
{
  const P1 = (n, nucid, e, de, j, t) => rec(nucid, [[8, 'P'], [9, n], [10, e], [20, de], [22, j], [40, t], [65, '6000']]);
  const NB = [
    rec('100NB', [[10, 'ADOPTED LEVELS']]),
    L('100NB', '0.0', '1+', '1.5 S', '2'), rec('100NB', [[6, '2'], [8, 'L'], [10, '%B-=100']]),
    L('100NB', '0.0+X', '5+', '3.0 S', '2', 'M1'), rec('100NB', [[6, '2'], [8, 'L'], [10, '%B-=100']]),
    L('100NB', '500.0', '(8-)', '12 US', '1', 'M2'), '',
    rec(' 98ZR', [[10, 'ADOPTED LEVELS']]), L(' 98ZR', '0.0', '0+', '30 S', '1'), '',
    rec('100MO', [[10, 'ADOPTED LEVELS']]), L('100MO', '0.0', '0+', 'STABLE'), L('100MO', '535.6', '2+', '12 PS'), '',
  ];
  /* The entries of 100NB, or of another nuclide, with one data set of the decay of these parents, as [state, par, ion]. */
  const read = (parents, dsid = '100NB B- DECAY', more = []) => {
    const b = P.createBuilder();
    b.addText([...NB, rec('100MO', [[10, dsid]]), ...parents, rec('100MO', [[8, 'N'], [10, '1.0'], [32, '1.0'], [42, '1.0']]), ...more,
      L('100MO', '0.0', '0+'), L('100MO', '535.6', '2+'), rec('100MO', [[8, 'B'], [22, '100']]), G('100MO', '535.6', '100'), ''].join('\n'));
    const { summary, details } = b.finish({});
    const rad = (z, a) => ((details.get(a) || { nuc: {} }).nuc[z] || {}).rad || [];
    return { entries: (z = 41, a = 100) => rad(z, a).map((r) => [r.s, r.par, r.ion]), rad, states: summary.nuclides.find((n) => n.z === 41 && n.a === 100).s };
  };
  const one = (...p) => read([P1('', '100NB', ...p)]).entries()[0].slice(0, 2);
  check('toy: a data set is of the state at the energy its parent record gives', [one('0.0', '', '1+', '1.5 S'), one('501', '', '(8-)', '12 US')], [[0, undefined], [2, undefined]]);
  check('... or, where that is given another way, of the one that lives as long, and says what it has', one('120', '5', '5+', '3.0 S'), [1, [[1, '120', '5', '5+', '3.0 S']]]);
  check('... within a factor of two and a half where the spin agrees, and a quarter where there is none to compare', [one('Y', '', '5+', '6.0 S')[0], one('Y', '', '', '3.6 S')[0], one('Y', '', '', '4.0 S')[0]], [1, 1, -1]);
  check('... not one of another spin, nor one further off than the energies leave room for', [one('Y', '', '4+', '3.3 S')[0], one('480', '', '8-', '15 US')[0], one('480', '2', '8-', '15 US')[0]], [-1, 2, -1]);
  check('... and where the spin and the half-life speak against the state at that energy, and for one other, of that: the two have changed places', one('0.0', '', '5+', '3.0 S'), [1, [[1, '0.0', '', '5+', '3.0 S']]]);
  check('... a level that is none of them is told as that', one('900', '1', '7-', '200 NS'), [-1, [[-1, '900', '1', '7-', '200 NS']]]);
  const both = read([P1('1', '100NB', '0.0', '', '1+', '1.5 S'), P1('2', '100NB', '120', '', '5+', '3.0 S')], '100NB B- DECAY (1.5 S+3.0 S)');
  check('a data set of two states is of neither by itself, and names both', both.entries(), [[-1, [[0, '0.0', '', '1+', '1.5 S'], [1, '120', '', '5+', '3.0 S']], undefined]]);
  check('... one that fits two states is of that which the other parent leaves', [one('Y', '', '(1+,5+)', '2.1 S')[0], read([P1('1', '100NB', 'Y', '', '(1+,5+)', '2.1 S'), P1('2', '100NB', '0.0', '', '1+', '1.5 S')]).entries()[0][1].map((p) => p[0])], [-1, [1, 0]]);
  check('... and no energy per decay is worked out from it, as from one that is of the state alone', [both, read([P1('', '100NB', '0.0', '', '1+', '1.5 S')])].map((r) => (r.states[0].emit || [])[2] > 0), [false, true]);
  const bare = read([P1('', '100NB', '0.0', '', '1+', '20 S')], '100NB[+41] B- DECAY (20 S)');
  check('atoms stripped of electrons are not the state, though it is their nucleus', bare.entries(), [[-1, [[0, '0.0', '', '1+', '20 S']], 41]]);
  const sf = read([P1('1', '98ZR', '0.0', '', '0+', '30 S'), P1('2', '100NB', '0.0', '', '1+', '1.5 S')], '98ZR,100NB SF DECAY');
  check('fragments of the fission of two nuclides are filed under both, and each entry says which the other is',
    [sf.entries(40, 98)[0], sf.entries()[0]].map(([s, par]) => [s, par.map((p) => [p[0], p[6], p[7]])]), [[-1, [[0, undefined, undefined], [0, 41, 100]]], [-1, [[0, 40, 98], [0, undefined, undefined]]]]);

  /* Intensities with no normalisation, and what the PN record says they are. */
  const grel = (opt, ris) => {
    const b = P.createBuilder();
    b.addText([...NB, rec('100MO', [[10, '100NB B- DECAY']]), P1('', '100NB', '0.0', '', '1+', '1.5 S'), rec('100MO', [[7, 'P'], [8, 'N'], [78, opt]]),
      L('100MO', '0.0', '0+'), ...ris.flatMap((of, i) => [L('100MO', String(1000 * (i + 1)), ''), ...of.map((ri, n) => G('100MO', String(500 + 10 * n + i), String(ri)))]), ''].join('\n'));
    return b.finish({}).details.get(100).nuc[41].rad[0].grel;
  };
  check('intensities relative to the others from the same level: the PN record says so and the numbers bear it out, the strongest of a level 100 or all of them together',
    [grel('6', [[100, 30], [100], [5, 100]]), grel('7', [[70, 30], [100], [40, 60.5]])], [2, 2]);
  check('... relative to one another where it does not, or where the numbers speak against it', [grel('5', [[100, 30], [100]]), grel(' ', [[100], [100]]), grel('6', [[230, 30], [12], [80]])], [1, 1, 1]);
}

/* Energies per decay, isomers and ways of decay where a data set leaves
   something out. 100NB, 1.5 s with 6 MeV to spare, by default decays by
   beta-minus to 100MO; levels are [energy, its records...]. */
{
  const at = (z, a) => (sum) => sum.nuclides.find((n) => n.z === z && n.a === a);
  const decay = ({ from = '100NB', to = '100MO', z = 41, mode = 'B-', q = '6000', own = '%B-=100', norm = [[10, '1.0'], [32, '1.0'], [42, '1.0']], opt = '', isomer, half = '1.5 S', qRec = '6000', state = '0.0', more = [], loose = [], levels }) => {
    const b = P.createBuilder();
    b.addText([
      rec(from, [[10, 'ADOPTED LEVELS']]), rec(from, [[8, 'Q'], [10, qRec]]),
      L(from, '0.0', '1+', state === '0.0' ? half : '9 S'), ...(own && state === '0.0' ? [rec(from, [[6, '2'], [8, 'L'], [10, own]])] : []),
      ...(state === '0.0' ? [] : [L(from, state, '6-', half, '', 'M1'), ...(own ? [rec(from, [[6, '2'], [8, 'L'], [10, own]])] : [])]), '',
      rec(to, [[10, 'ADOPTED LEVELS']]), L(to, '0.0', '0+', '20 S'), ...(isomer ? [L(to, isomer, '7-', '5 S', '', 'M1')] : []), '',
      rec(to, [[10, `${from.trim()} ${mode} DECAY`]]), rec(from, [[8, 'P'], [10, state], [22, state === '0.0' ? '1+' : '6-'], [40, half], [65, q]]),
      rec(to, [[8, 'N'], ...norm]), ...(opt ? [rec(to, [[7, 'P'], [8, 'N'], [78, opt]])] : []),
      ...loose.map((r) => rec(to, r)), ...levels.flatMap(([e, ...records]) => [L(to, e, '', '', '', e === isomer ? 'M1' : ''), ...records.map((r) => rec(to, r))]), '', ...more,
    ].join('\n'));
    const made = b.finish({});
    const st = at(z, +from.slice(0, 3))(made.summary).s[state === '0.0' ? 0 : 1];
    const { rad } = (made.details.get(+from.slice(0, 3)) || { nuc: {} }).nuc[z] || {};
    return { emit: st.emit, flags: st.emitx || 0, br: st.br, beta: ((rad && rad[0].b) || []).map((x) => x[3]), share: ((st.br[0] || [])[2] || []).map(([, , k, f]) => [k, +f.toFixed(4)]) };
  };
  const g = (e, ri = '', cc = '') => [[8, 'G'], [10, e], [22, String(ri)], [56, cc]];
  const beta = (ib, dib = '') => [[8, 'B'], [22, String(ib)], [30, dib]];
  const ec = (ie, ti) => [[8, 'E'], [32, String(ie)], [65, String(ti)]];
  const mev = (...v) => (r) => r.flags === v[3] && [0, 1, 2].every((i) => Math.abs((r.emit || [])[i] - v[i]) <= 1e-4 * Math.max(1, v[i]));

  /* The 50 keV level's ray has no intensity: what comes in goes on unseen. Of
     110 decays 40 feed 1500 keV and 70 1000 keV: 1181.8 keV on the average.
     Counted by the one ray that is seen to reach the ground state it was 12.5 MeV. */
  const rays = [['0.0'], ['50.0', g('50.0')], ['1000.0', g('950.0', 100), g('1000.0', 10)], ['1500.0', g('500.0', 40)]];
  const br1 = [[32, '1.0']];
  check('toy: no feedings, and gamma intensities only relative to each other: each level is fed by what leaves it beyond what comes down to it, all of it together the decays',
    decay({ norm: br1, levels: rays }), mev(0, 1.60606, 1.18182, 6));
  check('... with intensities per decay, what the gamma rays leave over goes to the ground state, and the 50 keV that nothing shows is conversion',
    decay({ norm: [[10, '0.5'], [32, '1.0']], levels: rays }), mev(0, 1.80833, 0.625, 4));
  check('... with intensities per decay that make too many decays, as many as there are', decay({ norm: [[10, '2.0'], [32, '1.0']], levels: rays }), mev(0, 1.60606, 1.18182, 4));
  check('... beside what the data set sends straight to the ground state', decay({ norm: [[32, '1.0'], [42, '1.0']], levels: [['0.0', beta(30)], ...rays.slice(1)] }), mev(0, 0.6 + 0.7 * 1.60606, 0.7 * 1.18182, 6));
  check('... gamma rays placed nowhere count where all of them together carry more than the levels fed have: 165 MeV in 110 decays with 20 of 2000 keV', decay({ norm: br1, loose: [g('2000.0', 20)], levels: rays }), mev(0, 1.5, 1.5, 6));
  check('... but no more than the decay has', decay({ norm: br1, loose: [g('5000.0', 500)], levels: rays }), mev(0, 0, 6, 6));
  const each = [['0.0'], ['1000.0', g('950.0', 100), g('1000.0', 10)], ['1500.0', g('500.0', 100)]];
  check('... intensities that say only how each level shares its own rays tell nothing of the feeding: beta-minus decay is then taken to go to the ground state', decay({ norm: br1, opt: '6', levels: each }), mev(0, 2, 0, 4));
  const zr = { to: '100ZR', mode: 'EC', own: '%EC+%B+=100', qRec: '-3000' };
  check('... and of electron capture nothing is said', decay({ ...zr, norm: br1, opt: '6', levels: each }).emit, undefined);
  check('... nor where a data set has no levels fed and no gamma rays', decay({ ...zr, levels: [['0.0']] }).emit, undefined);

  check('toy: feedings of more than all decays: the upper limits among them give way first',
    decay({ levels: [['0.0', beta(150, 'LT')], ['1000.0', beta(80), g('1000.0', 80)]] }), mev(0, 1.73333, 0.8, 2));
  check('... where that is not enough all do alike, and the gamma rays tell how much the levels had',
    decay({ levels: [['0.0'], ['1000.0', beta(120), g('1000.0', 160)], ['2000.0', beta(80), g('1000.0', 80)]] }), mev(0, 1.53333, 2.4, 2));
  check('... one per cent too many is let pass', decay({ levels: [['0.0', beta(21)], ['1000.0', beta(80), g('1000.0', 80)]] }), mev(0, 1.75333, 0.8, 0));

  /* Half of the decays are beta-minus, the other half fission, and of those 40 feed 2000 keV and 60 1000 keV: 20 and 30 of 100 decays of the nuclide. */
  const half = { own: '%B-=50$%SF=50', norm: [[10, '1.0'], [32, '0.5'], [42, '1.0']] };
  const fed = (up, low, one, two) => [['0.0'], ['1000.0', beta(low), g('1000.0', one)], ['2000.0', beta(up), g('1000.0', two)]];
  const whole = (0.2 * 4 + 0.3 * 5) / 3;
  check('toy: feedings per 100 decays of the branch are taken times the branching', [decay({ ...half, levels: fed(40, 60, 100, 40) })].map((r) => [mev(0, whole, 0.7, 0)(r), r.beta]), [[true, ['30', '20']]]);
  check('... but not those per 100 decays of the nuclide, though the normalisation says so: they add up to the branch, and to what the gamma rays leave each level',
    [decay({ ...half, levels: fed(20, 30, 100, 40) })].map((r) => [mev(0, whole, 0.7, 0)(r), r.beta]), [[true, ['30', '20']]]);
  check('... that they add up to the branch is not enough: by these gamma rays they are half of the branch, and the other half is not told of',
    [decay({ ...half, levels: fed(20, 30, 50, 20) })].map((r) => [mev(0, whole / 2, 0.35, 1)(r), r.beta]), [[true, ['15', '10']]]);
  check('... where no gamma ray tells, they have to be the branch to a hundredth', [50, 48].map((ib) => decay({ ...half, levels: [['0.0', beta(ib)]] })).map((r, i) => mev(0, [1, 0.48][i], 0, i)(r)), [true, true]);

  /* An energy is marked as low, 1, where it is of less than nine in ten of the decays. */
  const some = (ground) => decay({ levels: [['0.0', beta(ground)], ['1000.0', beta(60), g('1000.0', 60)]] });
  check('toy: feedings of 85 in 100 decays: the energy is of those, and marked; of 91 it is not', [mev(0, 0.5 + 1, 0.6, 1)(some(25)), mev(0, 0.62 + 1, 0.6, 0)(some(31))], [true, true]);
  const four = { norm: [[10, '1.25'], [32, '0.8'], [42, '1.25']], levels: [['0.0'], ['1000.0', beta(80), g('1000.0', 80)]] };
  check('... so is that of a nuclide with a way of decay that has no percentage, or whose beta decays are followed by neutrons in one of five',
    [decay({ ...four, own: '%B-=80$%A=?' }).flags, decay({ own: '%B-=100$%B-N=20', levels: four.levels }).flags, decay({ ...four, own: '%B-=80$%B-N=20' }).flags], [1, 1, 1]);
  check('... and not where the rest is fission, whose energy is not counted', decay({ ...four, own: '%B-=80$%SF=20' }), mev(0, 0.8 * 5 / 3, 0.8, 0));

  /* An isomer at 400 keV: 60 of 95 come by the unseen ray of the level above it, 10 by a ray that is seen, 20 straight. */
  const iso = [['0.0'], ['400.0', g('400.0', 90)], ['450.0', g('50.0')], ['1000.0', g('550.0', 60), g('600.0', 10), g('1000.0', 5)]];
  const through = decay({ isomer: '400.0', norm: br1, levels: iso });
  check('toy: the share of an isomer, where no feedings are given, is what comes down to it, seen or not, or what leaves it if that is more', through.share, [[1, 0.9474], [0, 0.0526]]);
  check('... and the energy it keeps is not the parent\'s', through, mev(0, (75 * 5000 + 20 * 5600) / 95 / 3000, 0.494737, 6));
  const pd = (...r) => decay({ isomer: '41.0', levels: [['0.0'], ['41.0'], ['500.0', ...r]] });
  check('... decays that no gamma ray accounts for go to the ground state where the rays reach it, and to the isomer where they end there', [pd(g('459.0', 10), g('500.0', 10)).share, pd(g('459.0', 10)).share], [[[0, 0.9], [1, 0.1]], [[1, 1]]]);
  check('... and have the energy of where they go', pd(g('459.0', 10)), mev(0, (0.1 * 5.5 + 0.9 * 5.959) / 3, 0.0459, 4));

  /* A record that gives electron capture and positrons only together: the share of positrons is worked out. Measured: 11C 99.77 %, 18F 96.86 %, 68Ga to the ground state 90.9 %, 64Cu 28.9 %, 89Zr to the 909 keV level 22.8 %. */
  const plus = (from, to, z, q) => decay({ from, to, z, mode: 'EC', own: '%EC+%B+=100', qRec: '1000', q, levels: [['0.0', ec('', 100)]] }).emit[2] / (2 * 0.51099895);
  const shares = [[' 11C ', ' 11B ', 6, '1981.7'], [' 18F ', ' 18O ', 9, '1655.9'], [' 68GA', ' 68ZN', 31, '2921.1'], [' 64CU', ' 64NI', 29, '1674.6'], [' 89ZR', ' 89Y ', 40, '1923.9'], [' 57CO', ' 57FE', 27, '836']].map((x) => plus(...x));
  check('toy: positrons where a record has only the total of them and electron capture, as measured to 0.02: 11C, 18F, 68Ga, 64Cu, 89Zr -- and none with less than two electron masses to spare', shares, (v) => [0.9977, 0.9686, 0.909, 0.289, 0.228, 0].every((x, i) => Math.abs(v[i] - x) < 0.02));
  const dy = (ie) => decay({ ...zr, levels: [['0.0', ec(ie, 94)], ['1000.0', ec('', 6), g('1000.0', 6)]] }).emit;
  check('... and where the capture given beside the total is only a part of it, the total counts', dy('4.1'), dy(''));

  const plain = [['0.0'], ['1000.0', beta(100), g('1000.0', 100)]];
  check('toy: a Q-value typed in MeV is known by the adopted one', decay({ q: '6.0', levels: plain }), mev(0, 5 / 3, 1, 0));
  check('... and one that only differs is the data set\'s own', decay({ q: '4000', levels: plain }), mev(0, 1, 1, 0));

  /* The ways of decay of a state whose adopted level names none. */
  const ways = (o) => decay({ own: '', levels: plain, ...o }).br;
  check('toy: a state whose adopted level names no way of decay goes as its own decay data set says, and is marked for it', ways({}), [['B-', 100, [[42, 100, 0, 1]], 2]]);
  check('... with no percentage where the data set has none', ways({ norm: [[10, '1.0']] }), [['B-', null, [[42, 100, 0, 1]], 2]]);
  const it = (br) => [rec('100NB', [[10, '100NB IT DECAY']]), rec('100NB', [[8, 'P'], [10, '300.0'], [22, '6-'], [40, '1.5 S']]), rec('100NB', [[8, 'N'], ...br]), L('100NB', '0.0'), L('100NB', '300.0', '', '', '', 'M1'), rec('100NB', g('300.0', 100)), ''];
  check('... an isomer too, by each data set it has', ways({ state: '300.0', norm: [[10, '1.0'], [32, '0.14'], [42, '1.0']], more: it([[10, '0.86'], [32, '0.86']]) }), (br) => JSON.stringify(br.map(([m, p, , mark]) => [m, p, mark]).sort()) === JSON.stringify([['B-', 14, 2], ['IT', 86, 2]]));
  check('... and the energy of both is the whole of it, that of the transition with no feedings to go by',
    decay({ own: '', state: '300.0', norm: [[10, '1.0'], [32, '0.14'], [42, '1.0']], levels: plain, more: it([[10, '1.0'], [32, '0.86']]) }), mev(0, 0.14 * 5.3 / 3, 0.14 + 0.86 * 0.3, 0));
  check('... while isomeric transition with no percentage is no more than what an isomer is taken for without it', decay({ own: '', state: '300.0', mode: 'XX', levels: [['0.0']], more: it([[10, '1.0']]) }).br, [['IT', 100, [[41, 100, 0, 1]], 1]]);
  check('... a stable nuclide has none, though a data set looks for one', ways({ half: 'STABLE' }), []);

  /* How large a part of the decays each way counts as: 5/3 MeV of electrons
     and 1 MeV of photons for all of the beta-minus decay, 5 MeV for the alpha
     decay (a particle of 4800 keV and the recoil, or Q), 0.3 MeV for the
     transition of the isomer. */
  const br = (...v) => [[10, '1.0'], [32, v[0]], [40, v[1] || ''], [42, '1.0']];
  const beside = (own, v, o) => decay({ own, norm: br(v), levels: plain, qRec: `${'6000'.padEnd(32)}5000`, ...o });
  const alpha = (...v) => [rec(' 96Y ', [[10, 'ADOPTED LEVELS']]), L(' 96Y ', '0.0', '0-', '5 S'), '',
    rec(' 96Y ', [[10, '100NB A DECAY']]), rec('100NB', [[8, 'P'], [10, '0.0'], [22, '1+'], [40, '1.5 S'], [65, '5000']]), rec(' 96Y ', [[8, 'N'], ...br(...v)]), L(' 96Y ', '0.0'), rec(' 96Y ', [[8, 'A'], [10, '4800'], [22, '100']]), ''];
  const each3 = (list, want) => [list.map((r, i) => want[i](r) || [r.emit, r.flags]), list.map(() => true)];
  check('toy: a way of decay counts by its adopted percentage, whether its data set has more, or less, or 1 for want of a better, or none',
    ...each3(['0.7', '0.5', '1.0', ''].map((v) => beside('%B-=60$%SF=40', v)), Array(4).fill(mev(0, 1, 0.6, 0))));
  const short = (own, v, x) => beside(own, v, { levels: [['0.0'], ['1000.0', beta(x), g('1000.0', x)]] });
  check('... and once: beside a branching of 1, feedings of fewer are per 100 decays of the nuclide, and come down to the percentage if they are more',
    ...each3([60, 90, 30].map((x) => short('%B-=60$%SF=40', '1.0', x)), [mev(0, 1, 0.6, 0), mev(0, 1, 0.6, 0), mev(0, 0.5, 0.3, 1)]));
  check('... what a neutron follows is a part of the beta branch, and of what its data set tells', beside('%B-=60$%B-N=20$%SF=40', '0.6'), mev(0, 1, 0.6, 0));
  check('... percentages of more than all decays are scaled down together, as in the chains', beside('%B-=60$%A=60', '0.6'), mev(2.5, 0.5 * 5 / 3, 0.5, 4));
  check('... a limit gives way to the branching of the data set where that is within it, and not where it is not',
    ...each3(['0.87', '0.7'].map((v) => beside('%B- GT 80$%SF LT 20', v)), [0.87, 0.8].map((x) => mev(0, x * 5 / 3, x, 0))));
  check('... an upper limit counts as what the other ways leave, and beside all of the decays as nothing',
    ...each3([beside('%B-=90$%A LT 20', '0.9'), beside('%B-=95$%A LT 2', '0.95'), beside('%B-=100$%A LT 20', '1.0')], [mev(0.5, 1.5, 0.9, 4), mev(0.1, 0.95 * 5 / 3, 0.95, 4), mev(0, 5 / 3, 1, 0)]));
  check('... the smaller of two first, but the one that a data set tells of before that',
    ...each3([{}, { more: alpha('') }].map((o) => beside('%B-=90$%A LT 20$%SF LT 5', '0.9', o)), [mev(0.25, 1.5, 0.9, 4), mev(0.5, 1.5, 0.9, 0)]));
  check('... and after a lower limit', beside('%B- GE 70$%A LE 60', ''), mev(1.5, 0.7 * 5 / 3, 0.7, 4));
  check('... that of a data set too, for a way the adopted level does not name, however small', ...each3(['0.02', '0.002'].map((v) => beside('%B-=100', '1.0', { more: alpha(v, 'LT') })), Array(2).fill(mev(0, 5 / 3, 1, 0))));
  check('... where a branching that is no limit counts, a small one beside a rounded 100 %, a larger one as far as there is room',
    ...each3([beside('%B-=100', '1.0', { more: alpha('0.002') }), beside('%B-=90', '0.9', { more: alpha('0.3') }), beside('%B-=100', '1.0', { more: alpha('0.3') })], [mev(0.01, 5 / 3, 1, 0), mev(0.5, 1.5, 0.9, 0), mev(0, 5 / 3, 1, 0)]));
  const isomer = (own, v, ...itBr) => beside(own, v, { state: '300.0', more: it(br(...itBr)) });
  check('... an isomer whose data sets have 133 % between them, 1 and a limit, counts for 90 % and 10 %', isomer('%B- AP 90$%IT AP 10', '1.0', '0.33', 'LT'), mev(0, 0.9 * 5.3 / 3, 0.9 + 0.03, 0));
  check('... of one whose adopted level names only the beta decay, the isomeric transition of a data set with 1 is nothing, and what is estimated in it leaves no mark',
    ...each3([isomer('%B- AP 100', '1.0', '1.0'), beside('%B- AP 100', '1.0', { state: '300.0', more: it([[32, '1.0']]) })], Array(2).fill(mev(0, 5.3 / 3, 1, 0))));
  check('... and an adopted way that no data set tells of gives way to one that a data set does, though the level does not name it', beside('%IT=79$%SF=21', '0.79', { state: '300.0' }), mev(0, 0.79 * 5.3 / 3, 0.79, 0));
  check('... and so does fission: of the half that is not, two fifths are too few', short('%SF=100', '0.5', 40), mev(0, 0.2 * 5 / 3, 0.2, 1));
  check('... of a beta branch without a data set, what a neutron follows is left out', beside('%IT=60$%B-=40$%B-N=5', '1.0', { mode: 'XX', state: '300.0', more: it(br('0.6')) }), mev(0, 0.35 * 6.3 / 3, 0.18, 4));

  /* A Q record goes on in one numbered 1: the values stay, and what the second has of them is added. */
  const q = (...more) => {
    const b = P.createBuilder();
    b.addText([rec('100NB', [[10, 'ADOPTED LEVELS']]), rec('100NB', [[8, 'Q'], [10, '6000'], [20, '10'], [22, '7000'], [30, '11'], [56, '2017WA10']]), ...more.map((x) => rec('100NB', [[6, '1'], [8, 'Q'], [10, x]])), L('100NB', '0.0', '1+', '1.5 S'), ''].join('\n'));
    return at(41, 100)(b.finish({}).summary).q;
  };
  check('toy: Q-values with a second record, numbered 1, that goes on with other names', [q('$S2N=12612 24$S2P=1.988E+4 3$'), q('$QA=-3918 SY 283$S2N=1.079E+4 20$')],
    [['6000', '10', '7000', '11', '', '', '', '', '2017WA10'], ['6000', '10', '7000', '11', '', '', '-3918', 'SY', '2017WA10']]);
}

/* ---------------------------------------------------------------- 3 */
{
  const b = P.createBuilder();
  b.addText(fs.readFileSync(path.join(__dirname, 'fixture', 'ensdf.003'), 'latin1'));
  const { summary, details } = b.finish({});
  const h3 = summary.nuclides.find((n) => n.z === 1 && n.a === 3);
  check('A=3: tritium half-life', h3.s[0].t, '12.32 Y');
  check('A=3: tritium decays to 3He', h3.s[0].br, [['B-', 100, [[2, 3, 0, 1]]]]);
  check('A=3: tritium Q(beta-) as the file gives it', [h3.q[0], h3.q[1]], ['18.5906', '32']);
  const he3 = summary.nuclides.find((n) => n.z === 2 && n.a === 3);
  check('A=3: 3He is stable', !!he3.s[0].st, true);
  const rad = details.get(3).nuc[1].rad;
  check('A=3: the beta spectrum of tritium is in its radiation', rad && rad[0].b && rad[0].b[0][2], '5.6817');
  check('A=3: nuclides searched for and not seen are counted apart', summary.release.unobserved >= 1, true);
}

/* ---------------------------------------------------------------- 4 */
const dataDir = path.join(ROOT, 'ensdf/data');
global.KVOT_ENSDF_DATA = (id, part, payload) => { global.__lastData = payload; };
const loadData = (file) => { new Function(fs.readFileSync(file, 'utf8'))(); return global.__lastData; };
const releases = loadData(path.join(dataDir, 'releases.js'));
check('a release is installed', releases.length >= 1, true);
const summary = loadData(path.join(dataDir, releases[0].id, 'summary.js'));
const idx = C.index(summary);
console.log(`\n${releases[0].label}: ${summary.release.nuclides} nuclides`);
check('the release has the whole chart', summary.release.nuclides > 3300, true);

/* The NNDC archive the database menu offers, and the names opened files get. */
{
  const nndc = loadData(path.join(dataDir, 'nndc.js'));
  const rs = nndc.releases;
  const date = (r) => (r.id.length === 6 ? r.id : `${r.id}01`);
  check('the NNDC archive list reaches from 2004 to the release on this site', [rs.length >= 100, rs[rs.length - 1].id, rs[0].id === releases[0].id], [true, '0403', true]);
  check('... newest first', rs.every((r, i) => !i || date(rs[i - 1]) > date(r)), true);
  check('... every file in its year\'s folder', rs.every((r) => r.files.length && r.files.every((f) => f.startsWith(`dist${r.id.slice(0, 2)}/`))), true);
  check('... a release in parts covers A = 1 on, or says what it lacks', rs.filter((r) => r.parts).every((r) => r.parts[0].startsWith('1-') || (r.missing && r.missing[0].startsWith('1-'))), true);
  check('... the two NNDC lists without A = 1-99 are marked', rs.filter((r) => r.missing).map((r) => r.id).sort(), ['170501', '210701']);
  globalThis.self = globalThis;
  globalThis.KVOT_ENSDF = P;
  new Function(fs.readFileSync(path.join(ROOT, 'ensdf/js/ensdf-open.js'), 'utf8'))();
  const label = (names) => self.KVOT_ENSDF_OPEN.labelFor(names).label;
  check('an opened release is named after its file: YYMMDD, its parts, or YYMM before 2012',
    [label(['ensdf_250101.zip']), label(['ensdf_120307_099.zip', 'ensdf_120307_199.zip']), label(['ENSDF_0410_099.zip']), label(['ensdf.003'])],
    ['ENSDF 2025-01-01', 'ENSDF 2012-03-07', 'ENSDF 2004-10', 'ensdf.003']);
  check('... the same name the archive list gives it, so the menu does not offer it twice', rs.filter((r) => ['250101', '120307', '0410'].includes(r.id)).map((r) => r.label).sort(),
    ['ENSDF 2004-10', 'ENSDF 2012-03-07', 'ENSDF 2025-01-01']);
}

const feed = (sym, a, k, dz, da) => {
  const z = C.ELEMENTS.findIndex(([s]) => s === sym);
  const st = idx.get(z, a).s[k];
  const out = {};
  for (const [, pct, ds] of st.br) for (const [z2, a2, k2, f] of ds) if (z2 === z + dz && a2 === a + da) out[k2] = (out[k2] || 0) + pct * f;
  return out;
};
check('234Th feeds 234mPa', feed('Th', 234, 0, 1, 0)[1], near(99.85, 0.1));
check('99Mo feeds 99mTc', feed('Mo', 99, 0, 1, 0)[1], near(87.6, 0.3));
check('137Cs feeds 137mBa', feed('Cs', 137, 0, 1, 0)[1], near(94.7, 0.2));
check('239Pu feeds 235mU', feed('Pu', 239, 0, -2, -4)[1], near(99.9, 0.1));
check('212Pb feeds the ground state of 212Bi, not its 25 min isomer', feed('Pb', 212, 0, 1, 0), { 0: 100 });
check('the 11 s isomer of 126Sb goes by IT to the 19 min one', idx.get(51, 126).s[2].br, (br) => br[0][0] === 'IT' && br[0][2][0][2] === 1);
check('90mY is a state though it carries no flag', idx.get(39, 90).s.length > 1 && idx.get(39, 90).s[1].e === '682.01', true);
check('235Ac, whose way of decay the file leaves to Q, has an assumed beta-minus branch', idx.get(89, 235).s[0].br, [['B-', 100, [[90, 235, 0, 1]], 1]]);
check('127Te, 191mTl and 68mCu go as their own decay data sets say, the adopted level naming no way', [[52, 127, 0], [81, 191, 1], [29, 68, 1]].map(([z, a, k]) => idx.get(z, a).s[k].br.map(([m, p, , mark]) => [m, p, mark])),
  [[['B-', 100, 2]], [['EC+B+', 100, 2]], [['IT', 86, 2], ['B-', 14, 2]]]);
check('240U goes to the 7 min isomer of 240Np, 206Au through the isomer of 206Hg', [feed('U', 240, 0, 1, 0)[1], feed('Au', 206, 0, 1, 0)[1]], [100, 100]);
check('a nuclide not observed is hidden', idx.get(2, 18).hidden, true);

const ends = (sym, a) => {
  const z = C.ELEMENTS.findIndex(([s]) => s === sym);
  const ch = C.buildChain(idx, z, a, 0, { minIsomerS: 1 });
  const out = {};
  for (const n of ch.nodes) if (n.st && n.st.st) out[`${n.a}${C.ELEMENTS[n.z][0]}`] = +(n.cum * 100).toPrecision(6);
  return { ends: out, members: ch.nodes.map((n) => n.kind === 'fission' ? 'SF' : C.name(n.z, n.a, n.k, n.nuc).text) };
};
const u238 = ends('U', 238);
/* All but the fission branches (5.45e-5 % from 238U itself) and the rare cluster decays. */
check('238U series ends in 206Pb', u238.ends['206Pb'], near(100, 1e-3));
check('238U series passes through 234mPa, 226Ra, 222Rn and 210Po', ['234mPa', '226Ra', '222Rn', '210Po'].every((m) => u238.members.includes(m)), true);
check('232Th series ends in 208Pb', ends('Th', 232).ends['208Pb'], near(100, 1e-4));
check('235U series ends in 207Pb', ends('U', 235).ends['207Pb'], near(100, 1e-3));
check('137Cs ends in 137Ba through 137mBa', ends('Cs', 137), (r) => r.members.join(' ') === '137Cs 137mBa 137Ba' && r.ends['137Ba'] === 100);

/* The half-life filter: a member shorter than the threshold -- nuclide or
   isomer (minHalfLifeS), or isomers alone (minIsomerS) -- is left out and
   the chain goes straight on: every branch it has is followed from the
   state that fed it. What went through an isomer's IT joins the arrow to the
   same nuclide (listed here as "(through ...)"); anything else is an arrow
   "via" the likeliest route's left-out members. */
const members = (sym, a, opt) => {
  const z = C.ELEMENTS.findIndex(([s]) => s === sym);
  return C.buildChain(idx, z, a, 0, opt).nodes.map((n) => C.name(n.z, n.a, n.k, n.nuc).text).join(' ');
};
const routes = (sym, a, opt) => {
  const z = C.ELEMENTS.findIndex(([s]) => s === sym);
  const ch = C.buildChain(idx, z, a, 0, opt);
  const out = {};
  for (const e of ch.root.out) {
    const to = e.to.kind === 'fission' ? 'SF' : C.name(e.to.z, e.to.a, e.to.k, e.to.nuc).text;
    out[`${to}${e.via.length ? ' via ' + e.via.map((x) => C.asciiText(x.name)).join(',') : ''}`] = +e.pct.toPrecision(4);
    if (!e.via.length && e.skipped.length) out[`${to} (through ${e.skipped.map((x) => C.asciiText(x.name)).join(',')})`] = +e.skippedPct.toPrecision(4);
  }
  return out;
};
check('isomers >= 1 h: 137Cs goes to 137Ba by one arrow, 94.7 % of it through 137mBa', routes('Cs', 137, { minIsomerS: 3600 }), { '137Ba': 100, '137Ba (through 137mBa)': 94.7 });
check('isomers >= 1 y: 99mTc is shortcut, beta-minus branch and all', routes('Mo', 99, { minIsomerS: C.YEAR_S }), { '99Tc': 100, '99Tc (through 99mTc)': 87.64, '99Ru via 99mTc': 0.003243 });
check('... and it is no longer a member', members('Mo', 99, { minIsomerS: C.YEAR_S }), '99Mo 99Tc 99Ru');
check('isomers >= 1 h: 234Th -> 234U 99.69 % via 234mPa, 234Pa directly and through its IT', routes('Th', 234, { minIsomerS: 3600 }), { '234Pa': 0.3101, '234Pa (through 234mPa)': 0.1598, '234U via 234mPa': 99.69 });
check('with no threshold 234mPa is drawn', members('Th', 234, {}).includes('234mPa'), true);
check('a branch of a left-out isomer below the smallest branch is left out too', routes('Mo', 99, { minIsomerS: C.YEAR_S, minBranch: 0.1 })['99Ru via 99mTc'], undefined);
{
  /* What the smallest branch leaves out is counted, so that the page can say that there is more. */
  const under = (z, a, least) => C.branchesUnder(idx.get(z, a).s[0], least);
  check('branches left out by the smallest one: the fission of 238U and the 14C of 226Ra, and none where it is 0', [under(92, 238, 1e-6), under(92, 238, 0.001), under(88, 226, 1e-6), under(88, 226, 0), under(83, 212, 1), under(83, 212, 50)], [0, 1, 1, 0, 0, 1]);
  check('... of a state that is not known, or is stable, none', [C.branchesUnder(null, 1), under(82, 206, 1)], [0, 0]);
}
{
  /* Several nuclides that decay side by side: a mixture. */
  const all = (start, opt) => C.buildChain(idx, ...start, opt).nodes.map((n) => C.name(n.z, n.a, n.k, n.nuc).text);
  const both = all([55, 137, 0], { also: [[27, 60, 0]] });
  check('chains of more than one start: 137Cs and 60Co, each with its own daughters', both.slice().sort(), all([55, 137, 0]).concat(all([27, 60, 0])).sort());
  check('... each member after all that come to it', ['137Cs 137mBa', '137mBa 137Ba', '60Co 60Ni'].every((p) => both.indexOf(p.split(' ')[0]) < both.indexOf(p.split(' ')[1])), true);
  const year = { minHalfLifeS: C.YEAR_S };
  check('... a start is there however short it lives, and a member that is a start as well is there once', [all([92, 238, 0], { ...year, also: [[86, 222, 0]] }).filter((m) => m === '222Rn').length, all([92, 238, 0], year).includes('222Rn'), all([92, 238, 0], { ...year, also: [[88, 226, 0]] })], [1, false, all([92, 238, 0], year)]);
}
check('members >= 1 y: 238U goes to 234U via 234Th and 234mPa', routes('U', 238, { minHalfLifeS: C.YEAR_S }), { SF: 5.45e-5, '234U via 234Th,234mPa': 100 });
check('... 226Ra to 210Pb via 222Rn to 214Po', routes('Ra', 226, { minHalfLifeS: C.YEAR_S })['210Pb via 222Rn,218Po,214Pb,214Bi,214Po'], 100);
check('... 210Pb to 206Pb via 210Bi and 210Po', routes('Pb', 210, { minHalfLifeS: C.YEAR_S }), { '206Pb via 210Bi,210Po': 100 });
{
  const ch = C.buildChain(idx, 92, 238, 0, { minHalfLifeS: C.YEAR_S });
  check('... and no member but the start lives less than a year', ch.nodes.filter((n) => n !== ch.root && n.st && !n.st.st && !(n.st.ts >= C.YEAR_S)).length, 0);
  check('... while 206Pb still takes all the decays', ch.nodes.find((n) => n.key === '82,206,0').cum * 100, near(100, 1e-3));
}
check('the start stays however short it lives: 218Po (3 min) to 210Pb at 1 y', routes('Po', 218, { minHalfLifeS: C.YEAR_S })['210Pb via 214Pb,214Bi,214Po'], 100);
{
  /* 131mSn's IT has no percentage: the arrow keeps what is known and says it may be more. */
  const ch = C.buildChain(idx, 49, 131, 0, { minIsomerS: 60 });
  const e = ch.root.out.find((x) => x.to.key === '50,131,0' && !x.via.length);
  check('a branch with no percentage on the way leaves the known part: 131In -> 131Sn at least 96.8 %', [+e.pct.toPrecision(3), e.more], [96.8, true]);
  const pd = C.buildChain(idx, 46, 131, 0, { minHalfLifeS: C.YEAR_S }).root.out.find((x) => x.to.key === '54,131,0');
  check('... so 131Pd reaches 131Xe at 1 y by a known share, not "?"', pd.pct > 90 && pd.more, true);
}
{
  /* Worked out once per left-out state, not route by route. */
  const t0 = process.cpuUsage();
  for (const n of idx.list) if (!n.hidden && n.s.length && !n.s[0].st) C.buildChain(idx, n.z, n.a, 0, { minHalfLifeS: 1000 * C.YEAR_S });
  check('every chain at 1000 y in under 5 s of the processor’s time', worked(t0), (ms) => ms < 5000);
}

/* Parents: the states that decay to a state, and the chain built going up. */
{
  const nm = (n) => C.name(n.z, n.a, n.k, idx.get(n.z, n.a)).text;
  /* Sorted by name, as the expected values are written. */
  const direct = (z, a, k = 0) => Object.fromEntries(C.parentsOf(idx, z, a, k).map((p) => [`${nm(p)} ${p.mode}`, p.pct === null ? null : +(p.pct * p.f).toPrecision(4)]).sort((p, q) => (p[0] < q[0] ? -1 : 1)));
  check('parents of 226Ra: 230Th by alpha, 226Fr by beta-minus, 226Ac by its 17 % of electron capture', direct(88, 226), { '226Ac EC': 17, '226Fr B-': 100, '230Th A': 100 });
  check('parents of 234U, each with the share of its decays that lands in the ground state', direct(92, 234), { '234Np EC+B+': 100, '234Pa B-': 75.71, '234mPa B-': 99.84, '234mU IT': 100, '238Pu A': 100 });
  check('36Cl has none: 36S and 36Ar are stable', C.parentsOf(idx, 17, 36, 0), []);
  const up = (z, a, k, opt = {}) => C.buildChain(idx, z, a, k, { minIsomerS: 1, ...opt, up: true });
  const reach = (ch) => Object.fromEntries(ch.nodes.filter((n) => n !== ch.root).map((n) => [nm(n), +(n.cum * 100).toPrecision(5)]));
  const ra = up(88, 226, 0);
  check('going up from 226Ra: 230Th, 234U, 238U and 238Pu all reach it by every decay', ['230Th', '234U', '238U', '238Pu'].map((m) => reach(ra)[m]), [100, 100, 100, 100]);
  /* 226Ac's modes add up to 100.006 % and are scaled down to 100, as everywhere: 16.999 %. */
  check('... 226Ac by its 17 %, and its beta-minus branch to 226Th, which never gets there, is not drawn', [reach(ra)['226Ac'], ra.nodes.some((n) => nm(n) === '226Th'), ra.nodes.find((n) => nm(n) === '226Ac').out.map((e) => e.mode)], [16.999, false, ['EC']]);
  check('... the start is the last of the members, as the decays run, and the only one with nothing to decay to', [ra.nodes[ra.nodes.length - 1] === ra.root, ra.nodes.filter((n) => !n.out.length).length], [true, 1]);
  check('... depth is the most steps a member takes to the start: 230Th 1, 234U 2, 238U 6 (by 234Th, 234mPa and the IT to 234Pa)', ['230Th', '234U', '238U'].map((m) => ra.nodes.find((n) => nm(n) === m).depth), [1, 2, 6]);
  const ra1y = up(88, 226, 0, { minIsomerS: 0, minHalfLifeS: C.YEAR_S });
  check('members >= 1 y: 238U goes to 234U via 234Th and 234mPa, as going down', ra1y.edges.find((e) => nm(e.from) === '238U').via.map((v) => v.name).join(','), '²³⁴Th,²³⁴ᵐPa');
  check('... and no member but the start lives less than a year', ra1y.nodes.filter((n) => n !== ra1y.root && !(n.st.ts >= C.YEAR_S)).length, 0);
  check('... those left out with nothing drawn above them are listed (238Pa, 2.3 min)', ra1y.leftOut.some((x) => x.key === '91,238,0'), true);
  check('the start stays however short it lives: 234mPa (1.16 min) has 238U above it at 1 y', up(91, 234, 1, { minIsomerS: 0, minHalfLifeS: C.YEAR_S }).edges.some((e) => nm(e.from) === '238U' && e.to.k === 1), true);
  check('a stable state is no parent, though 136Ce keeps a 2EC mode with no percentage', [C.parentsOf(idx, 56, 136, 0).some((p) => p.z === 58), up(56, 136, 0).nodes.some((n) => n.z === 58)], [true, false]);
  check('nothing above 36Cl: the chain is its start alone', up(17, 36, 0).nodes.length, 1);
  const pb = up(81, 205, 0, { minIsomerS: 0 });
  check('a chain with more parents than the drawing allows is cut off, and no member is left without a way down', [pb.truncated, pb.nodes.length, pb.nodes.every((n) => n === pb.root || n.out.length)], [true, 400, true]);

  /* Going up and going down agree: a member's share of decays that reach the
     start is the start's share in the member's own chain, and every arrow is
     the same arrow. Every pair, at three settings -- or, with
     --every-setting, at all 55 the page offers (20 s; run it when a release
     is installed). */
  const Y = C.YEAR_S;
  const lives = [{}, { minIsomerS: 1 }, ...[1e-3, 1, 60, 3600, 86400, Y, 10 * Y, 100 * Y, 1000 * Y].map((s) => ({ minHalfLifeS: s }))];
  const settings = process.argv.includes('--every-setting')
    ? [0, 1e-6, 0.001, 0.1, 1].flatMap((minBranch) => lives.map((l) => ({ ...l, minBranch })))
    : [{ minIsomerS: 1 }, { minHalfLifeS: Y }, { minHalfLifeS: 3600, minBranch: 1 }];
  let pairs = 0, differ = 0, arrows = 0, arrowsDiffer = 0;
  const t0 = Date.now();
  for (const opt of settings) {
    const memo = new Map();
    const down = (n) => {
      let d = memo.get(n.key);
      if (!d) { d = C.buildChain(idx, n.z, n.a, n.k, { ...opt, maxNodes: 1e5 }); d.byKey = new Map(d.nodes.map((x) => [x.key, x])); memo.set(n.key, d); }
      return d;
    };
    for (const n of idx.list) {
      for (let k = 0; k < n.s.length; k++) {
        const st = n.s[k];
        const min = Math.max(opt.minHalfLifeS || 0, k > 0 ? opt.minIsomerS || 0 : 0);
        /* A start that would be left out as a member of another chain is not in it to compare. */
        const startLeftOut = !st.st && (st.br || []).length && min > 0 && !(st.ts >= min);
        const ch = C.buildChain(idx, n.z, n.a, k, { ...opt, up: true, maxNodes: 1e5 });
        for (const x of ch.nodes) {
          if (x === ch.root) continue;
          const d = down(x);
          for (const e of x.out) {
            if (startLeftOut && e.to === ch.root) continue;
            arrows++;
            const f = d.edges.find((g) => g.key === e.key);
            if (!f || f.pct !== e.pct || f.more !== e.more || f.inferred !== e.inferred || f.limit !== e.limit || f.via.map((v) => v.key).join() !== e.via.map((v) => v.key).join()) arrowsDiffer++;
          }
          if (startLeftOut) continue;
          pairs++;
          const t = d.byKey.get(ch.root.key);
          if (!t || Math.abs(t.cum - x.cum) > 1e-12 * Math.max(1, t.cum) || !!t.cumUnknown !== !!x.cumUnknown || !!t.bounded !== !!x.bounded) differ++;
        }
      }
    }
  }
  console.log(`up against down: ${pairs} pairs, ${arrows} arrows in ${Date.now() - t0} ms`);
  check('going up and going down give the same share for every pair of start and member', [pairs > 30000, differ], [true, 0]);
  check('... and the same arrows', [arrows > 40000, arrowsDiffer], [true, 0]);
  const t1 = process.cpuUsage();
  for (const n of idx.list) for (let k = 0; k < n.s.length; k++) C.buildChain(idx, n.z, n.a, k, { minIsomerS: 1, up: true });
  check('the parents of every state, as the page draws them, in under 3 s of the processor’s time', worked(t1), (ms) => ms < 3000);

  /* Every state that feeds a member is a member: what a member of the parents
     holds is what it would hold in any chain the same amounts start. */
  const th = C.buildChain(idx, 90, 230, 0, { minIsomerS: 1 });
  const at = (ch, key, n0key, times) => {
    const sys = C.decaySystem(ch);
    const n0 = new Float64Array(sys.members.length);
    n0[sys.members.findIndex((m) => m.key === n0key)] = 1e20;
    const i = sys.members.findIndex((m) => m.key === key);
    return C.decayAt(sys, n0, times).A.map((A) => A[i]);
  };
  const times = [1e3, 1e4, 1e5].map((y) => y * C.YEAR_S);
  const grownUp = at(ra, '88,226,0', '90,230,0', times), grownDown = at(th, '88,226,0', '90,230,0', times);
  check('226Ra grown in from 230Th: the same in the parents of 226Ra as in the chain of 230Th', grownUp.every((v, i) => Math.abs(v - grownDown[i]) <= 1e-12 * grownDown[i]), true);
}
check('superscript runs', C.supRuns('²³⁸U 4.5×10⁻⁹ y').map((r) => (r.sup ? `^${r.t}` : r.t)).join(''), '^238U 4.5×10^−9 y');
check('plain text for a <select>', C.asciiText('²³⁸U · 5.45×10⁻⁵ %'), '238U · 5.45E-5 %');

check('names: 99mTc from "99mTc"', C.parseQuery('99mTc'), { z: 43, a: 99, iso: 'm' });
check('names: "99Mo" is molybdenum, not an isomer of oxygen', C.parseQuery('99Mo'), { z: 42, a: 99, iso: '' });
check('names: Tc-99m, cobalt-60, 178m2Hf', [C.parseQuery('Tc-99m').a, C.parseQuery('cobalt-60').z, C.parseQuery('178m2Hf').iso], [99, 27, 'm2']);
check('numbers are set in one way, however the file writes them',
  ['1.0E-5', '8.E-5', '31.E+2', '-9.E2', '.0277', '-.036', '.20E+3', '980.', '-17.', '0.', '12.50', '108+X', 'S(N)+.5', ''].map((v) => C.asciiText(C.valueParts(v, '').value)),
  ['1.0E-5', '8E-5', '31E2', '-9E2', '0.0277', '-0.036', '0.20E3', '980', '-17', '0', '12.50', '108+X', 'S(N)+.5', '']);
check('... and an energy without a power of ten that only moves its point', ['8355734E-9', '980.', '31.E+2', '.5', '1332.508', '108+X'].map((v) => C.energyText(v)),
  ['0.008355734', '980', '3100', '0.5', '1332.508', '108+X']);
{
  const near = { s: [{ e: '0' }, { e: '100.0', ms: 'M' }, { e: '100.6', ms: 'M' }] };
  check('names: ... of two levels within a keV of the energy the nearer one is meant, and none that is further off', ['(100.4)', '(100.1)', '(101.5)', '(102)', '(97)'].map((e) => C.stateForLabel(near, e)), [2, 1, 2, -1, -1]);
}
check('names: a lone isomer is m even when flagged M1', C.name(91, 234, 1, idx.get(91, 234)).text, '234mPa');
check('names: 178m2Hf', C.name(72, 178, 2, idx.get(72, 178)).text, '178m2Hf');
/* The evaluators flag two isomers of 69Ge and three of 144Tb as M, and those of 124Sn as nothing and M1. */
{
  const of = (z, a) => idx.get(z, a).s.map((st, k) => C.name(z, a, k, idx.get(z, a)));
  check('names: one that would share its label with another isomer goes by the energy of its level', [of(32, 69), of(65, 144), of(50, 124)].map((list) => list.map((n) => n.text)),
    [['69Ge', '69mGe', '69Ge (397.96)'], ['144Tb', '144mTb', '144Tb (476.2)', '144Tb (517.1)'], ['124Sn', '124Sn (2325.01)', '124m1Sn']]);
  check('names: ... with superscripts too, and with a key without a blank', [C.plainName(50, 124, 1, idx.get(50, 124)), of(50, 124)[1].key, of(50, 124)[1].long], ['¹²⁴Sn (2325.01)', '124Sn(2325.01)', 'tin-124 (2325.01)']);
  const lost = [], twice = [];
  let states = 0;
  for (const n of idx.list) {
    const seen = new Set();
    n.s.forEach((st, k) => {
      states += 1;
      const nm = C.name(n.z, n.a, k, n);
      if (seen.has(nm.text)) twice.push(nm.text);
      seen.add(nm.text);
      for (const said of [nm.key, nm.text, nm.long]) { const p = C.findState(idx, said); if (!p || p.z !== n.z || p.a !== n.a || p.k !== k) lost.push(said); }
    });
  }
  check('names: no two states have the same, and each is found by its key, its text and its long name', [states, twice, lost], [4972, [], []]);
  const at = (q) => { const p = C.findState(idx, q); return p && [p.z, p.a, p.k].join(); };
  check('names: the energy of a level may be up to 1 keV off, with a decimal comma, a unit or a blank for the plus', [at('Sn-124 (2324.6)'), at('124Sn (2325,01 keV)'), at('136Pm(70.0 Y)'), at('136Pm (70.0+Y)')], ['50,124,1', '50,124,1', '61,136,2', '61,136,2']);
  check('names: ... and one that no isomer lies at is none', [at('124Sn (1200)'), at('124Sn ()'), at('124mSn (2325)'), at('Sn (2325.01)'), at('60Co (58.59)')], [null, null, null, null, '27,60,1']);
}
check('percent: 5.45e-5', C.pctText(5.45e-5), '5.45×10⁻⁵ %');
check('percent: 0.0037', C.pctText(0.0037), '0.0037 %');

/* The ICRP 107 cross-check, as the page's Help states it: isomers under a
   minute that only decay by IT passed through, as ICRP does. What the Help
   says of it is held to what comes out here. */
{
  const help = (() => {
    const page = fs.readFileSync(path.join(ROOT, 'ensdf.html'), 'utf8');
    const topic = page.slice(page.indexOf('id="help-checks"'), page.indexOf('id="help-access"'));
    return topic.replace(/<\/(?:p|li|h4|ul)>/g, ' ').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ');
  })();
  const said = (words) => check(`the Help: ${words}`, help.includes(words), true);
  const src = fs.readFileSync(path.join(ROOT, 'resources/js/rndecaydata.js'), 'utf8');
  const decaydata = new Function(src + '; return decaydata;')();
  const symZ = {};
  C.ELEMENTS.forEach(([s], z) => { symZ[s] = z; });
  const Y = C.YEAR_S;
  const parse = (nm) => { const m = /^([A-Za-z]+)-(\d+)(m|n)?$/.exec(nm); return m ? { z: symZ[m[1]], a: +m[2], iso: !!m[3] } : null; };
  const stateFor = (n, iso, t) => {
    if (!iso) return 0;
    let best = -1, bd = Infinity;
    n.s.forEach((s, k) => { if (k && s.ts) { const d = Math.abs(Math.log10(s.ts / t)); if (d < bd) { bd = d; best = k; } } });
    return bd < 0.2 ? best : -1;
  };
  const byName = new Map(decaydata.map((d) => [d.name, d]));
  let agree = 0, total = 0, stable = 0;
  const differ = [];       // the names of the radionuclides whose branches are not the same
  for (const d of decaydata) {
    const p = parse(d.name);
    const n = p && idx.get(p.z, p.a);
    if (!n || !n.s.length) continue;
    const k = stateFor(n, p.iso, d.Halflife_y * Y);
    if (k < 0) continue;
    total++;
    const ch = C.buildChain(idx, p.z, p.a, k, { minIsomerS: 60, maxNodes: 1e4 });
    const ens = new Map();
    for (const e of ch.root.out) {
      if (e.pct === null) continue;
      const key = e.to.kind === 'fission' ? 'SF' : `${e.to.z},${e.to.a},${e.to.k}`;
      ens.set(key, (ens.get(key) || 0) + e.pct / 100);
    }
    const icrp = new Map();
    for (const pr of d.Progenies || []) {
      let key = 'SF';
      if (pr.name !== 'SF') {
        const q = parse(pr.name);
        const dn = idx.get(q.z, q.a), dd = byName.get(pr.name);
        key = `${q.z},${q.a},${q.iso ? (dn && dd ? stateFor(dn, true, dd.Halflife_y * Y) : -9) : 0}`;
      }
      icrp.set(key, (icrp.get(key) || 0) + pr.br);
    }
    const ok = [...new Set([...ens.keys(), ...icrp.keys()])].every((key) => {
      const x = ens.get(key) || 0, y = icrp.get(key) || 0;
      return Math.abs(x - y) <= 0.02 || Math.abs(x - y) <= 0.1 * Math.max(x, y);
    });
    if (ok) agree++;
    if (!(d.Halflife_y > 0)) stable++;          // stable there: it is not one of the radionuclides
    else if (!ok) differ.push(d.name);
  }
  console.log(`ICRP 107: ${agree} of ${total} nuclides agree, ${stable} of them stable there; not these radionuclides: ${differ.join(', ')}`);
  check('ICRP 107: at least 1460 of the 1508 nuclides give the same branches', agree >= 1460 && total >= 1500, true);
  /* The Help counts radionuclides alone: that stable nuclides are stable in both says nothing of the branches. */
  const radio = total - stable, count = (n) => String(n).replace(/(\d)(\d{3})$/, '$1,$2');
  said(`${count(radio - differ.length)} of ${count(radio)} radionuclides of ${idx.summary.release.label} have the same daughters, each with a share within 2 percentage points or 10 %`);
  said(`The other ${differ.length} differ for one of these reasons`);
  check('... and those it names as differing do', ['V-50', 'Zr-93', 'Pu-232', 'Ag-100m', 'Nd-134', 'Rb-81'].filter((n) => !differ.includes(n)), []);
  check('... all of which the Help has', ['50V', '93Zr', '232Pu', '100mAg', '134Nd', '81Rb'].filter((n) => !new RegExp(`(?<!\\d)${n}\\b`).test(help)), []);
  said('Some nuclides that ICRP counts as stable have a decay here: 209Bi and 130Te are two');
  check('... and they do', [['Bi-209', 83, 209], ['Te-130', 52, 130]].map(([name, z, a]) => [byName.get(name).Halflife, (idx.get(z, a).s[0].br || []).length > 0]), [['Stable', true], ['Stable', true]]);

  /* Emitted energy per decay against ICRP 107, with isomers under a minute
     counted with their parents (secular equilibrium) as ICRP counts them. */
  let eTotal = 0, eOk = 0, aOk = 0, eN = 0, eNear = 0;
  for (const d of decaydata) {
    const p = parse(d.name);
    const n = p && idx.get(p.z, p.a);
    if (!n || !n.s.length) continue;
    const k = stateFor(n, p.iso, d.Halflife_y * Y);
    if (k < 0 || !n.s[k] || n.s[k].st) continue;
    if ((n.s[k].br || []).some((b) => b[0] === 'SF' && (b[1] || 0) > 1)) continue;
    const ref = [d.Alpha_energy || 0, d.Electron_energy || 0, d.Photon_energy || 0];
    const R = ref[0] + ref[1] + ref[2];
    const v = C.chainEmission(idx, C.buildChain(idx, p.z, p.a, k, { minIsomerS: 60, maxNodes: 40 }).root).v;
    const T = v[0] + v[1] + v[2];
    eN++;
    if (Math.abs(T - R) <= 0.05 * R || Math.abs(T - R) < 0.001) eOk++;
    if (Math.abs(T - R) <= 0.1 * R || Math.abs(T - R) < 0.001) eNear++;
    if (Math.abs(v[0] - ref[0]) <= 0.05 * ref[0] || Math.abs(v[0] - ref[0]) < 0.002) aOk++;
    eTotal++;
  }
  console.log(`ICRP 107 energies: total within 5 % for ${eOk} of ${eN}, within 10 % for ${eNear}, alpha for ${aOk}`);
  check('ICRP 107: the energy given off per decay within 5 % for at least 1040 of the ~1260 nuclides', eOk >= 1040 && eN >= 1200, true);
  check('... and the alpha energy (with the recoil) for at least 1250', aOk >= 1250, true);
  said('the total energy per decay is within 5 % for four nuclides in five, and within 10 % for nine in ten');
  check('... and it is', [eOk / eN >= 0.8, eNear / eN >= 0.9], [true, true]);
}

/* Energies of particular nuclides, MeV per decay: [alpha, electrons, photons]. */
{
  const em = (z, a, k = 0) => idx.get(z, a).s[k].emit;
  check('210Po gives off its whole Q in alpha and recoil, 5.407 MeV', em(84, 210)[0], near(5.4075, 0.002));
  check('60Co: 0.097 MeV of electrons, 2.50 MeV of photons (ICRP 0.0969, 2.504)', [+em(27, 60)[1].toFixed(3), +em(27, 60)[2].toFixed(2)], [0.097, 2.5]);
  check('137Cs gives off its beta (ICRP 0.188 MeV); the 662 keV gamma ray is 137mBa\'s', [Math.abs(em(55, 137)[1] - 0.188) < 0.003, em(55, 137)[2] < 0.01], [true, true]);
  check('234mPa: 0.83 MeV all told (ICRP 0.833)', em(91, 234, 1).reduce((t, x) => t + x, 0), near(0.833, 0.02));
  check('55Fe, electron capture: its X-rays and Auger electrons, estimated (ICRP 1.66 and 4.16 keV)', [em(26, 55)[2], em(26, 55)[1]], (v) => Math.abs(v[0] - 0.00166) < 0.0005 && Math.abs(v[1] - 0.00416) < 0.001);
  /* Short-lived states whose data sets leave out what feeds the levels, or
     give more of it than all decays, or whose adopted level does not say how
     they decay: once 89.6 MeV for 132Pr, 10.6 for 238Pa, 9.9 for 194Bi. */
  const all = (z, a, k = 0) => +(em(z, a, k) || [NaN]).reduce((t, x) => t + x, 0).toPrecision(3);
  check('238Pa, 160mEu, 208Hg, 234Ac, 231Ra, 195Pb, 194Bi and 183Hg: what their gamma rays leave them, in MeV', [all(91, 238), all(63, 160, 1), all(80, 208), all(89, 234), all(88, 231), all(82, 195), all(83, 194), all(80, 183)], [2.16, 2.88, 2.31, 2.7, 1.16, 1.64, 3.81, 3.07]);
  check('152Ho, fed by upper limits of 217 %, and 191mTl and 68mCu by their own data sets', [all(67, 152), all(81, 191, 1), all(29, 68, 1)], [3.77, 1.11, 1.18]);
  check('132Pr, whose gamma rays are given relative only to those of the same level: not known', em(59, 132), undefined);
  /* Data sets with feedings per 100 decays of the nuclide, which their normalisation takes times the branching once more. */
  check('117mIn, 131mTe, 145mGd, 137mCe and 197mPt: their feedings count once (ICRP 0.525, 1.64, 0.874, 0.262 and, with 197mAu, 0.409)',
    [all(49, 117, 1), all(52, 131, 1), all(64, 145, 1), all(58, 137, 1), all(78, 197, 1)], [0.525, 1.57, 0.874, 0.26, 0.394]);
  /* Each way of decay by its adopted percentage. By the branchings of their
     data sets 111 % of the decays of 210Fr counted, and four times too many
     of 179Au's went by alpha decay. */
  check('210Fr, 211Fr, 58mMn, 117mAg, 199mPb, the second isomers of 98Y and 214Rn, 271Sg and 179Au: by the adopted percentages',
    [all(87, 210), all(87, 211), all(25, 58, 1), all(47, 117, 1), all(82, 199, 1), all(39, 98, 2), all(86, 214, 2), all(106, 271), all(79, 179)], [4.97, 6.03, 3.73, 2, 0.444, 5.64, 0.619, 4.37, 1.32]);
  check('202Pb and 278Bh: an upper limit of alpha decay is nothing where another way takes all of the decays', [all(82, 202), em(107, 278)], [0.0112, undefined]);
  /* The mark of an energy that is too low, from less than nine in ten of the decays. */
  const low = (z, a, k = 0) => (idx.get(z, a).s[k].emitx || 0) & 1;
  check('marked as not all known: 228Pa, 161Er, 120mI, 207Rn, 133mTe and 247mMd, whose feedings add up to too little, 169mRe, of which 0.2 % is known, and 87As, whose neutrons are not counted',
    [low(91, 228), low(68, 161), low(53, 120, 1), low(86, 207), low(52, 133, 1), low(101, 247, 1), low(75, 169, 1), low(33, 87)], Array(8).fill(1));
  check('... and not where one data set has few feedings and the others the rest: 54Mn, 133mBa, 197mHg, 225Ra; nor 252Cf, of which 3 % is fission',
    [low(25, 54), low(56, 133, 1), low(80, 197, 1), low(88, 225), low(98, 252)], Array(5).fill(0));
  /* What a state gives off is no more than its decays have, Q and its own
     energy, where all of its ways are ones whose Q the file has and allows:
     156mPm's 2 % of alpha decay is beta-minus by its data set. Alpha energies
     are the evaluators' own, and up to 6 % above Q. */
  const qOf = (e, i) => (e && e.q && e.q[i] ? P.num(e.q[i]) : NaN);
  let states = 0;
  const over = [];
  for (const e of idx.list) {
    e.s.forEach((st, k) => {
      if (!st.emit) return;
      const has = (st.br || []).reduce((t, [m, pct]) => {
        const Q = m === 'IT' ? 0 : m === 'A' ? qOf(e, 6) : m === 'B-' ? qOf(e, 0) : /^(EC|B\+|EC\+B\+)$/.test(m) ? -qOf(idx.get(e.z - 1, e.a), 0) : pct < 0.5 ? 0 : NaN;
        return t + (pct === null || (pct && Q + st.en < 0) ? NaN : pct / 100) * (Q + st.en);
      }, 0);
      if (!(has > 0)) return;
      states++;
      if (1000 * st.emit.reduce((t, x) => t + x, 0) > 1.06 * has) over.push(C.asciiText(C.name(e.z, e.a, k, e).text));
    });
  }
  check('no state gives off more than its decays have, but for the 6 % that some alpha energies are above Q', [states > 3200, over], [true, []]);
  /* The alpha energy by itself, against the adopted percentage: not where that is a lower limit, nor by a Q in MeV, which 186Tl has. */
  const alphas = idx.list.flatMap((e) => e.s.flatMap((st, k) => {
    const [, pct, , , op] = (st.br || []).find(([m]) => m === 'A') || [];
    const has = pct / 100 * (qOf(e, 6) + st.en);
    return st.emit && has > 0 && !/>/.test(op || '') && qOf(e, 6) > 100 ? [[C.asciiText(C.name(e.z, e.a, k, e).text), 1000 * st.emit[0] / has]] : [];
  }));
  check('... nor more by alpha decay than its adopted percentage of Q', [alphas.length > 800, alphas.filter(([, x]) => x > 1.06)], [true, []]);
  check('every Q-value is a number', idx.list.filter((e) => [0, 2, 4, 6].some((i) => e.q && e.q[i] && !/^-?(\d+\.?\d*|\.\d+)(E[-+]?\d+)?$/i.test(e.q[i]))).map((e) => `${e.a} ${e.z}: ${e.q}`), []);
  check('no energy per decay is negative or not a number', idx.list.every((e) => e.s.every((st) => !st.emit || st.emit.every((x) => x >= 0 && Number.isFinite(x)))), true);
  check('only a state that is not stable goes by its own data set, and only where its adopted level names no way that can be read (26O has "2n=100", 234Bk "A~50")',
    idx.list.every((e) => e.s.every((st) => !(st.br || []).some((b) => b[3] === 2) || (!st.st && !P.branchesOf(st.dm || []).length))), true);

  /* A member carries what the half-life setting leaves out below it. */
  const ra = C.buildChain(idx, 88, 226, 0, { minHalfLifeS: C.YEAR_S });
  const car = C.chainEmission(idx, ra.root);
  check('at T½ >= 1 y 226Ra carries 222Rn, 218Po, 214Pb, 214Bi and 214Po in equilibrium', ['86,222,0', '84,218,0', '82,214,0', '83,214,0', '84,214,0'].every((kk) => ra.root.carried.some((c) => c.key === kk && Math.abs(c.f - 1) < 0.001)), true);
  check('... and their alpha energy with its own: about 24.4 MeV a decay', car.v[0], near(4.871 + 5.590 + 6.115 + 7.833, 0.1));
}

/* The decay: CRAM on a chain. */
{
  const day = 86400;
  const two = { nodes: [{ key: 'p', kind: 'state', st: { ts: 2 * day } }, { key: 'd', kind: 'state', st: { ts: 8 * day } }, { key: 's', kind: 'state', st: { st: 1 } }],
    edges: [{ from: { key: 'p' }, to: { key: 'd' }, pct: 100 }, { from: { key: 'd' }, to: { key: 's' }, pct: 100 }] };
  const sys2 = C.decaySystem(two);
  const r2 = C.decayAt(sys2, [100 * 2 * day / Math.LN2, 0, 0], [5 * day, 2000 * day]);
  check('two-member chain: the daughter\'s activity after 5 d is Bateman\'s (15.7214 Bq, as rdc.html checks)', r2.A[0][1], near(15.721436067628932, 1e-9));
  check('... and after 2000 d every atom is in the stable end', r2.N[1][2] / (100 * 2 * day / Math.LN2), near(1, 1e-12));
  /* Equal half-lives, where the Bateman formula divides by zero: A_d = A0 lambda t exp(-lambda t). */
  const eq = { nodes: [{ key: 'p', kind: 'state', st: { ts: day } }, { key: 'd', kind: 'state', st: { ts: day } }], edges: [{ from: { key: 'p' }, to: { key: 'd' }, pct: 100 }] };
  const l = Math.LN2 / day;
  const re = C.decayAt(C.decaySystem(eq), [1 / l, 0], [3 * day]);
  check('equal half-lives, which the Bateman formula cannot do: A0 λt e^-λt', re.A[0][1], near(l * 3 * day * Math.exp(-l * 3 * day), 1e-12));
  /* 238U: secular equilibrium after 10 My, and no atom lost over 10^10 y. */
  const u = C.buildChain(idx, 92, 238, 0, { minIsomerS: 1 });
  const su = C.decaySystem(u);
  const n0 = new Float64Array(su.members.length); n0[0] = 1e24;
  const ru = C.decayAt(su, n0, [1e7 * C.YEAR_S, 1e10 * C.YEAR_S]);
  const eqOk = su.members.every((m, i) => !(su.lambda[i] > 0) || m.cum < 1e-6 || Math.abs(ru.A[0][i] / ru.A[0][0] - m.cum) < 2e-4 * Math.max(1, m.cum));
  check('238U after 10 My: every member in secular equilibrium, its activity the parent\'s times its share', eqOk, true);
  check('... and after 10^10 y the atoms add up to what there was', ru.N[1].reduce((t, x) => t + x, 0) / 1e24, near(1, 1e-11));
  check('... 238U itself as 2^-(t/T½)', ru.N[1][0] / 1e24, near(Math.exp(-Math.LN2 * 1e10 * C.YEAR_S / u.root.st.ts), 1e-12));

  /* The decays since t = 0, for the energies integrated over time: the
     integral of each member's activity, counted along with the decay. */
  const one = { nodes: [{ key: 'p', kind: 'state', st: { ts: day } }, { key: 's', kind: 'state', st: { st: 1 } }], edges: [{ from: { key: 'p' }, to: { key: 's' }, pct: 100 }] };
  const lts = [];
  for (let e = -15; e <= 4; e += 0.25) lts.push(Math.pow(10, e));
  const r1 = C.decayAt(C.decaySystem(one), [1e20, 0], lts.map((x) => (x * day) / Math.LN2), { decays: true });
  check('decays since t = 0 of one nuclide: N0 (1 - e^-λt), for λt from 1e-15 to 1e4', Math.max(...lts.map((x, i) => Math.abs(r1.D[i][0] / (-1e20 * Math.expm1(-x)) - 1))), (v) => v < 1e-12);
  const l1 = Math.LN2 / (2 * day), l2 = Math.LN2 / (8 * day), t5 = 5 * day, p0 = (100 * 2 * day) / Math.LN2;
  const d2 = C.decayAt(sys2, [p0, 0, 0], [t5], { decays: true }).D[0];
  check('... the daughter\'s in the two-member chain as Bateman\'s integral', d2[1] / (p0 * (l2 * -Math.expm1(-l1 * t5) - l1 * -Math.expm1(-l2 * t5)) / (l2 - l1)), near(1, 1e-12));
  check('... and with equal half-lives, N0 (1 - e^-λt (1 + λt))', C.decayAt(C.decaySystem(eq), [1 / l, 0], [3 * day], { decays: true }).D[0][1] * l, near(1 - Math.exp(-l * 3 * day) * (1 + l * 3 * day), 1e-12));
  const tq = 1e10 * C.YEAR_S;
  const rd = C.decayAt(su, n0, [1e7 * C.YEAR_S, tq], { decays: true });
  check('... the activities and atoms of the 238U chain the same to the last bit with the counting or without', rd.A.every((A, k) => A.every((v, i) => Object.is(v, ru.A[k][i]))) && rd.N.every((N, k) => N.every((v, i) => Object.is(v, ru.N[k][i]))), true);
  const end = su.members.findIndex((m) => m.key === '82,206,0');
  check('... and 206Pb at 10^10 y holds what its feeders\' decays sent it', su.rows[end].reduce((s, [j, f]) => s + f * rd.D[1][j], 0) / rd.N[1][end], near(1, 1e-12));
  /* Against the activity summed by Simpson's rule in ln t, member by member. */
  const M = 6000, u0 = Math.log(1e-12), u1 = Math.log(tq), h = (u1 - u0) / M;
  const us = Array.from({ length: M + 1 }, (_, q) => u0 + q * h);
  const rq = C.decayAt(su, n0, us.map(Math.exp));
  let worst = 0;
  su.members.forEach((m, i) => {
    if (!(su.lambda[i] > 0) || !(rd.D[1][i] > 1e-6 * rd.D[1][0])) return;
    let s = 0;
    for (let q = 0; q <= M; q++) s += (q === 0 || q === M ? 1 : q % 2 ? 4 : 2) * rq.A[q][i] * Math.exp(us[q]);
    worst = Math.max(worst, Math.abs(((s * h) / 3) / rd.D[1][i] - 1));
  });
  check('... every member\'s decays in 10^10 y as its activity integrated by Simpson\'s rule (6000 steps in ln t), to 1e-9', worst, (v) => v < 1e-9);
}

/* Little left of much: gone to in steps (decayAt()'s opt.fine), each value is
   right by itself, where the way there in one is only right beside the
   largest. Held against the sum of the exponentials, worked in whole numbers
   of 10^-160. */
{
  const P10 = 160, ONE = 10n ** BigInt(P10);
  const big = (x) => { const [m, e] = x.toExponential(16).split('e'), d = BigInt(m.replace('.', '')), k = P10 + Number(e) - 16; return k >= 0 ? d * 10n ** BigInt(k) : d / 10n ** BigInt(-k); };
  const mul = (a, b) => (a * b) / ONE, div = (a, b) => (a * ONE) / b;
  const number = (a) => { const s = (a < 0n ? -a : a).toString(); return (a < 0n ? -1 : 1) * Number(`${s[0]}.${s.slice(1, 18) || '0'}e${s.length - 1 - P10}`); };
  /* e to the power -x: of x halved ten times and more by its series, and then squared as often. */
  const expOf = (x) => {
    if (x > 400n * ONE) return 0n;
    let y = x, k = 0, term = ONE, s = ONE;
    while (y > ONE / 1024n) { y /= 2n; k++; }
    for (let i = 1n; i < 60n && term; i++) { term = -mul(term, y) / i; s += term; }
    for (; k; k--) s = mul(s, s);
    return s;
  };
  /* Every member's atoms after t: each is a sum of the exponentials of what leads to it, and of its own. */
  const exact = (sys, n0, t) => {
    const X = [...sys.lambda].map((v) => mul(big(v), big(t))), ex = X.map(expOf), c = [];
    return X.map((x, i) => {
      const row = new Map();
      let s = 0n, v = 0n;
      for (const [j, f] of sys.rows[i]) for (const [k, q] of c[j]) row.set(k, (row.get(k) || 0n) + mul(mul(big(f), X[j]), q));
      for (const [k, q] of row) { row.set(k, div(q, x - X[k])); s += row.get(k); }
      row.set(i, big(n0[i]) - s);
      c.push(row);
      for (const [k, q] of row) v += mul(q, ex[k]);
      return number(v);
    });
  };
  const start = (list) => {
    const at = list.map(([name]) => C.findState(idx, name)), ch = C.buildChain(idx, at[0].z, at[0].a, at[0].k, { minIsomerS: 1, also: at.slice(1).map((s) => [s.z, s.a, s.k]) });
    const sys = C.decaySystem(ch), n0 = new Float64Array(sys.members.length);
    list.forEach(([, bq], q) => { const i = sys.members.findIndex((m) => m.key === `${at[q].z},${at[q].a},${at[q].k}`); n0[i] = bq / sys.lambda[i]; });
    return { sys, n0, i: (name) => { const s = C.findState(idx, name); return sys.members.findIndex((m) => m.key === `${s.z},${s.a},${s.k}`); } };
  };
  let worst = 0, atOnce = 0, values = 0;
  for (const [list, years] of [
    [[['137Cs', 1e15]], [1, 100, 1500, 3000, 8000]],
    [[['131I', 1e12]], [0.01, 1, 2, 5]],
    [[['222Rn', 1e15], ['226Ra', 1]], [1e-6, 0.1, 0.3, 1, 3, 100, 1e4]],
    [[['99Mo', 1e12]], [1e-4, 1e-2, 0.3, 2]],
    [[['238U', 1000]], [1, 1e4, 1e9, 1e12]],
  ]) {
    const m = start(list), times = years.map((y) => y * C.YEAR_S), most = Math.max(...m.n0);
    const got = C.decayAt(m.sys, m.n0, times, { fine: true }).N, once = C.decayAt(m.sys, m.n0, times).N;
    times.forEach((t, q) => exact(m.sys, m.n0, t).forEach((v, i) => {
      if (!(v > 1e-60 * most)) return;
      values++;
      worst = Math.max(worst, Math.abs(got[q][i] / v - 1));
      atOnce = Math.max(atOnce, Math.abs(once[q][i] / v - 1));
    }));
  }
  console.log(`in steps: ${values} values, ${worst.toExponential(1)} off at the most; at once ${atOnce.toExponential(1)}`);
  check('in steps, every member down to 10^-60 of what there was is right to eight figures, of 137Cs, 131I, 99Mo, 238U and of 222Rn beside a little 226Ra', [values > 200, worst < 5e-9], [true, true]);
  check('... as it is not when the way is gone at once', atOnce > 1, true);
  const cs = start([['137Cs', 1e15]]), life = Math.LN2 / cs.sys.lambda[0], long = [299 * life, 301 * life];
  check('1 PBq of 137Cs is 0.973 Bq after 1500 years', C.decayAt(cs.sys, cs.n0, [1500 * C.YEAR_S], { fine: true }).A[0][cs.i('137Cs')], near(0.973, 0.002));
  check('... and after 300 half-lives nothing, while its daughter is all there', C.decayAt(cs.sys, cs.n0, long, { fine: true }).N.map((N) => [N[0] > 0, +(N[cs.i('137Ba')] / cs.n0[0]).toPrecision(9)]), [[true, 1], [false, 1]]);
  const back = [1500, 3, 700].map((y) => y * C.YEAR_S);
  check('... and times out of order are each as they would be alone', C.decayAt(cs.sys, cs.n0, back, { fine: true }).A.every((A, q) => near(1, 1e-10)(A[0] / C.decayAt(cs.sys, cs.n0, [back[q]], { fine: true }).A[0][0])), true);
}

/* What is only a limit counts as far as the other ways leave room, and what
   has no percentage as what they leave, where it is alone: no state has more
   than all of its decays. */
{
  const share = (name, opt = { minIsomerS: 0 }) => {
    const s = C.findState(idx, name), sys = C.decaySystem(C.buildChain(idx, s.z, s.a, s.k, opt)), i = sys.members.findIndex((m) => m.key === `${s.z},${s.a},${s.k}`);
    const to = sys.members.flatMap((m, q) => sys.rows[q].filter(([j]) => j === i).map(([, f]) => `${m.kind === 'fission' ? 'fission' : C.asciiText(C.plainName(m.z, m.a, m.k, m.nuc))} ${+(100 * f).toFixed(3)}`));
    return [+(100 * sys.kept[i]).toFixed(4), ...to.sort()];
  };
  let states = 0, less = 0;
  const over = [];
  for (const n of idx.list) {
    n.s.forEach((st, k) => {
      if (st.st || !(st.ts > 0) || !(st.br || []).length) return;
      const kept = C.buildChain(idx, n.z, n.a, k, { minIsomerS: 0, maxNodes: 30 }).root.out.reduce((sum, e) => sum + e.counts, 0);
      states++;
      if (kept > 100 + 1e-7) over.push([C.asciiText(C.name(n.z, n.a, k, n).text), kept]);
      if (kept < 99.5) less++;
    });
  }
  console.log(`branches that count: ${states} states, ${less} of them with less than 99.5 % of their decays`);
  check('no state sends its daughters more than all of its decays', [states > 4000, over], [true, []]);
  check('... and all but one in thirty no less', less < states / 30, true);
  check('91mY, IT about 100 % and β- under 1.5 %: every decay is to 91Y', share('91mY'), [100, '91Y 100']);
  check('187mTl, two ways under 99.9 % each beside alpha of 0.15 %: they share what it leaves', share('187mTl'), [100, '183Au 0.15', '187Hg 49.925', '187Tl 49.925']);
  check('290Fl, electron capture of about 100 % and two upper limits of 50 %: the limits are nothing', share('290Fl'), [100, '290Nh 100']);
  check('185Pb, alpha 34 % and electron capture with no figure: that has the rest', share('185Pb'), [100, '181Hg 34', '185Tl 66']);
  check('258mMd, electron capture 85 % and alpha under 1.2 %: the rest is told of nowhere', share('258mMd'), [86.2, '254Es 1.2', '258Fm 85']);
  check('257Es, two ways and no figure for either: nothing is followed', share('257Es'), [0]);
  check('60Co and 252Cf, whose ways are all given', [share('60Co'), share('252Cf')], [[100, '60Ni 100'], [100, '248Cm 96.898', 'fission 3.102']]);
  /* One mole of 187mTl is one mole for ever, though its two limits alone say two. */
  const tl = C.findState(idx, '187mTl'), sys = C.decaySystem(C.buildChain(idx, tl.z, tl.a, tl.k, { minIsomerS: 0 })), n0 = new Float64Array(sys.members.length);
  n0[sys.members.findIndex((m) => m.key === `${tl.z},${tl.a},${tl.k}`)] = 1;
  check('1 mol of 187mTl stays 1 mol', C.decayAt(sys, n0, [1, 60, 3600, 1e12]).N.map((N) => +N.reduce((sum, v) => sum + v, 0).toPrecision(10)), [1, 1, 1, 1]);
  /* The drawing says what the database does: a limit is the limit. */
  const y = C.findState(idx, '91mY'), beta = C.buildChain(idx, y.z, y.a, y.k, { minIsomerS: 0 }).root.out.find((e) => e.mode === 'B-');
  check('... and an arrow still has the limit as it is given', [beta.pct, beta.limit, beta.counts], [1.5, '<', 0]);
}

console.log(`\n${checks - failures.length} of ${checks} checks pass`);
if (failures.length) { console.log('failed:\n  ' + failures.join('\n  ')); process.exit(1); }
